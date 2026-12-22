package com.miaosend.plugin

import android.Manifest
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject

/** 系统通知栏：渠道、弹通知、去重 */
object Notify {
    const val EXTRA_OPEN = "miaosend.open"
    private const val DAY = 86400000L
    private val lock = Any()

    fun prefs(ctx: Context) = ctx.getSharedPreferences("miaosend_notify", Context.MODE_PRIVATE)!!

    /** 妙传的界面是不是正开着 */
    @Volatile
    var resumed = false

    fun allowed(ctx: Context): Boolean {
        val granted = Build.VERSION.SDK_INT < 33 ||
            ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        return granted && NotificationManagerCompat.from(ctx).areNotificationsEnabled()
    }

    private fun channel(ctx: Context, id: String) {
        if (Build.VERSION.SDK_INT < 26) return
        val name = when (id) { "mail" -> "新邮件"; "todo" -> "待办提醒"; else -> "发送结果" }
        val level = if (id == "send") NotificationManager.IMPORTANCE_DEFAULT else NotificationManager.IMPORTANCE_HIGH
        ctx.getSystemService(NotificationManager::class.java).createNotificationChannel(NotificationChannel(id, name, level))
    }

    /**
     * 弹一条通知，返回弹出来没有。key 相同的只弹一次：
     * 待办到点时，系统闹钟和界面里的检查可能先后都来报。
     */
    fun show(ctx: Context, channel: String, key: String, title: String, body: String, open: JSONObject?): Boolean {
        if (!allowed(ctx)) return false
        synchronized(lock) {
            if (key.isNotEmpty()) {
                val now = System.currentTimeMillis()
                val shown = try { JSONObject(prefs(ctx).getString("shown", "{}")!!) } catch (_: Exception) { JSONObject() }
                if (shown.has(key)) return true
                for (k in shown.keys().asSequence().toList()) if (now - shown.optLong(k) > 10 * DAY) shown.remove(k)
                shown.put(key, now)
                prefs(ctx).edit().putString("shown", shown.toString()).apply()
            }
        }
        channel(ctx, channel)
        val tag = key.ifEmpty { "$channel:${System.currentTimeMillis()}" }
        val launch = (ctx.packageManager.getLaunchIntentForPackage(ctx.packageName) ?: return false).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            if (open != null) putExtra(EXTRA_OPEN, open.toString())
        }
        val tap = PendingIntent.getActivity(ctx, tag.hashCode(), launch, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val n = NotificationCompat.Builder(ctx, channel)
            .setSmallIcon(R.drawable.ic_miaosend_notify)
            .setColor(0xFF3071E1.toInt())
            .setContentTitle(title)
            .setContentText(body.lineSequence().firstOrNull() ?: "")
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setCategory(if (channel == "mail") NotificationCompat.CATEGORY_EMAIL else if (channel == "todo") NotificationCompat.CATEGORY_REMINDER else NotificationCompat.CATEGORY_STATUS)
            .setPriority(if (channel == "send") NotificationCompat.PRIORITY_DEFAULT else NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(tap)
            .build()
        return try {
            NotificationManagerCompat.from(ctx).notify(tag, 1, n)
            true
        } catch (_: SecurityException) {
            false
        }
    }
}

/**
 * 待办到点提醒：妙传没开着也要弹，所以交给系统闹钟。
 * 界面把以后的提醒全部存过来，这里只给最近的一条定闹钟，响了再定下一条。
 */
object Reminders {
    private val lock = Any()

    private fun load(ctx: Context) = try { JSONArray(Notify.prefs(ctx).getString("reminders", "[]")!!) } catch (_: Exception) { JSONArray() }

    fun set(ctx: Context, items: JSONArray) {
        synchronized(lock) { Notify.prefs(ctx).edit().putString("reminders", items.toString()).apply() }
        schedule(ctx)
    }

    /** 到点的都弹出来，再定下一条 */
    fun fireDue(ctx: Context) {
        val due = mutableListOf<JSONObject>()
        synchronized(lock) {
            val now = System.currentTimeMillis()
            val rest = JSONArray()
            val all = load(ctx)
            for (i in 0 until all.length()) {
                val it = all.getJSONObject(i)
                if (it.optLong("time") <= now) due.add(it) else rest.put(it)
            }
            if (due.isNotEmpty()) Notify.prefs(ctx).edit().putString("reminders", rest.toString()).apply()
        }
        val ops = WidgetData.ops(ctx)
        // 已经在桌面小组件上勾掉的不再提醒
        for (it in due) if (ops.optJSONObject(it.optJSONObject("open")?.optString("id") ?: "")?.optBoolean("done") != true) Notify.show(ctx, "todo", it.optString("key"), it.optString("title"), it.optString("body"), it.optJSONObject("open"))
        schedule(ctx)
    }

    private fun schedule(ctx: Context) {
        val all = load(ctx)
        var next = Long.MAX_VALUE
        for (i in 0 until all.length()) next = minOf(next, all.getJSONObject(i).optLong("time", Long.MAX_VALUE))
        val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val pi = PendingIntent.getBroadcast(
            ctx, 1, Intent(ctx, ReminderReceiver::class.java), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        if (next == Long.MAX_VALUE) am.cancel(pi)
        else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, pi)
    }
}

/** 闹钟响了；开机、升级、改系统时间后闹钟会丢或不准，也在这里重新定 */
class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        Reminders.fireDue(ctx.applicationContext)
        val pending = goAsync()
        Widgets.refreshAsync(ctx.applicationContext) { pending?.finish() }
    }
}

/** 后台收信的 Rust 入口（src-tauri/src/lib.rs） */
object MailCheck {
    init { System.loadLibrary("file_quick_mail_lib") }

    @JvmStatic
    external fun check(data: String, cache: String, metered: Boolean): String
}

/** 妙传没开着时，系统大约每 15 分钟（系统允许的最短间隔）叫醒一次，收一次信，有新邮件就弹通知 */
class MailCheckJob : JobService() {
    override fun onStartJob(params: JobParameters): Boolean {
        val ctx = applicationContext
        Thread {
            try {
                Reminders.fireDue(ctx) // 闹钟被省电策略拦下时，在这里补上
                val p = Notify.prefs(ctx)
                val data = p.getString("data", "") ?: ""
                // 界面正开着时由界面自己收；要弹通知或者桌面上有小组件时才需要收
                val wantNotify = Notify.allowed(ctx) && WidgetData.config(ctx).optBoolean("notifyMail", true)
                if (data.isNotEmpty() && !Notify.resumed && (wantNotify || Widgets.any(ctx))) {
                    val cm = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
                    val caps = cm.getNetworkCapabilities(cm.activeNetwork)
                    val wifi = caps?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true || caps?.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) == true
                    val r = MailCheck.check(data, p.getString("cache", "") ?: "", !wifi)
                    if (r.isNotEmpty()) {
                        val n = JSONObject(r)
                        val uid = n.optLong("uid")
                        val open = JSONObject().put("kind", if (n.optInt("count") == 1) "mail" else "inbox").put("uid", uid)
                        Notify.show(ctx, "mail", "mail:$uid", n.optString("title"), n.optString("body"), open)
                    }
                }
            } catch (_: Throwable) {
            }
            Widgets.refresh(ctx)
            jobFinished(params, false)
        }.start()
        return true
    }

    override fun onStopJob(params: JobParameters) = false

    companion object {
        private const val ID = 7301

        fun schedule(ctx: Context) {
            val js = ctx.getSystemService(Context.JOB_SCHEDULER_SERVICE) as JobScheduler
            if (js.allPendingJobs.any { it.id == ID }) return
            js.schedule(
                JobInfo.Builder(ID, ComponentName(ctx, MailCheckJob::class.java))
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                    .setPeriodic(15 * 60 * 1000L)
                    .setPersisted(true)
                    .build()
            )
        }
    }
}
