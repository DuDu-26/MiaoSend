package com.miaosend.plugin

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.text.SpannableString
import android.text.Spanned
import android.text.style.StrikethroughSpan
import android.util.Log
import android.view.View
import android.widget.RemoteViews
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.security.MessageDigest
import java.util.Calendar

/** 一条待办在小组件里要用到的内容。day = 离今天几天（null = 没有日期） */
class WTodo(val id: String, val title: String, val day: Int?, val done: Boolean)
class WMail(val uid: Long, val from: String, val subject: String, val ts: Long)

/**
 * 小组件的数据：直接读界面和收信存下来的文件（todos.json、邮件列表、config.json），
 * 所以妙传没开着时也能显示。在小组件上打的勾先记在 ops 里，等界面打开后由界面写进待办（同步、日历都走原来的流程）。
 */
object WidgetData {
    private val lock = Any()
    private fun prefs(ctx: Context) = ctx.getSharedPreferences("miaosend_widget", Context.MODE_PRIVATE)
    fun dataDir(ctx: Context): File? = Notify.prefs(ctx).getString("data", "")?.takeIf { it.isNotEmpty() }?.let { File(it) }

    private fun readObj(f: File) = try { JSONObject(f.readText()) } catch (_: Exception) { JSONObject() }
    private fun readArr(f: File) = try { JSONArray(f.readText()) } catch (_: Exception) { JSONArray() }
    private fun objs(a: JSONArray?) = if (a == null) emptyList() else (0 until a.length()).mapNotNull { a.optJSONObject(it) }
    private fun strs(a: JSONArray?) = if (a == null) emptyList() else (0 until a.length()).map { a.optString(it) }

    fun config(ctx: Context): JSONObject = dataDir(ctx)?.let { readObj(File(it, "config.json")) } ?: JSONObject()

    // ---- 在小组件上打的勾：{ 待办 id: { done, at } } ----
    fun ops(ctx: Context): JSONObject = synchronized(lock) {
        try { JSONObject(prefs(ctx).getString("ops", "{}")!!) } catch (_: Exception) { JSONObject() }
    }

    fun setOp(ctx: Context, id: String, done: Boolean) = synchronized(lock) {
        val o = ops(ctx).put(id, JSONObject().put("done", done).put("at", System.currentTimeMillis()))
        prefs(ctx).edit().putString("ops", o.toString()).commit()
    }

    /** 界面已经写进待办的那几笔可以删了；期间又点过的（时间不同）留着 */
    fun clearOps(ctx: Context, applied: JSONObject) = synchronized(lock) {
        val o = ops(ctx)
        for (id in applied.keys()) if (o.optJSONObject(id)?.optLong("at") == applied.optJSONObject(id)?.optLong("at")) o.remove(id)
        prefs(ctx).edit().putString("ops", o.toString()).commit()
    }

    fun setHiddenBoxes(ctx: Context, a: JSONArray) = prefs(ctx).edit().putString("hidden", a.toString()).apply()

    // ---- 待办 ----
    private fun midnight(offset: Int = 0) = Calendar.getInstance().apply {
        set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
        add(Calendar.DAY_OF_YEAR, offset)
    }

    private fun dayOf(ymd: String): Int? {
        val p = ymd.split("-").mapNotNull { it.toIntOrNull() }
        if (p.size != 3) return null
        val c = midnight().apply { set(p[0], p[1] - 1, p[2]) }
        return Math.round((c.timeInMillis - midnight().timeInMillis) / 86400000.0).toInt()
    }

    /** 没做完的按日期排（逾期在最前，没日期的在后），今天做完的放最后；keep 是刚打勾的那条，先留在原位 */
    fun todos(ctx: Context, keep: String? = null): List<WTodo> {
        val dir = dataDir(ctx) ?: return emptyList()
        val ops = ops(ctx)
        val today = midnight().timeInMillis
        val open = mutableListOf<WTodo>()
        val finished = mutableListOf<Pair<Long, WTodo>>()
        for (t in objs(readArr(File(dir, "todos.json")))) {
            val id = t.optString("id")
            var done = t.optBoolean("done")
            var doneAt = t.optLong("doneAt")
            ops.optJSONObject(id)?.let {
                if (it.optLong("at") >= t.optLong("updatedAt", t.optLong("createdAt"))) { done = it.optBoolean("done"); doneAt = it.optLong("at") }
            }
            val title = t.optString("title").trim().ifEmpty { "未命名待办" }
            if (done && id != keep) {
                if (doneAt >= today) finished.add(doneAt to WTodo(id, title, null, true))
                continue
            }
            // 截止日和还没到的节点，哪个近就显示哪个
            var day = dayOf(t.optString("ddl"))
            var name = title
            for (n in objs(t.optJSONArray("nodes"))) {
                if (n.optBoolean("done")) continue
                val d = dayOf(n.optString("date")) ?: continue
                if (d >= 0 && (day == null || d < day)) {
                    day = d
                    name = n.optString("title").trim().let { if (it.isEmpty()) title else "$title · $it" }
                }
            }
            open.add(WTodo(id, name, day, done))
        }
        return open.sortedBy { it.day ?: Int.MAX_VALUE } + finished.sortedByDescending { it.first }.map { it.second }
    }

    // ---- 未读邮件（近一周） ----
    private fun decodeBox(s: String) = Regex("&([^-]*)-").replace(s) { m ->
        val b = m.groupValues[1]
        if (b.isEmpty()) "&"
        else try { String(android.util.Base64.decode(b.replace(',', '/'), android.util.Base64.DEFAULT), Charsets.UTF_16BE) } catch (_: Exception) { m.value }
    }

    /** null = 没开收信 */
    fun unread(ctx: Context, cfg: JSONObject): List<WMail>? {
        val dir = dataDir(ctx) ?: return null
        if (!cfg.optBoolean("inboxEnabled")) return null
        val root = File(cfg.optString("mailDir").trim().ifEmpty { File(dir, "mail").path }, ".miaosend")
        val hidden = strs(try { JSONArray(prefs(ctx).getString("hidden", "[]")) } catch (_: Exception) { null })
        val since = midnight(-6).timeInMillis / 1000
        val out = mutableListOf<WMail>()
        fun take(file: String, slot: Long) {
            for (m in objs(readObj(File(root, file)).optJSONArray("items"))) {
                if (m.optBoolean("seen") || m.optBoolean("sync") || m.optLong("ts") < since) continue
                val from = m.optString("fromName").ifEmpty { m.optString("fromAddr") }.ifEmpty { "（未知发件人）" }
                // 编号规则和 mailcore 的 box_id 一致：高 32 位是文件夹序号
                out.add(WMail((slot shl 32) or (m.optLong("uid") and 0xFFFFFFFFL), from, m.optString("subject").ifBlank { "（无主题）" }, m.optLong("ts")))
            }
        }
        if ("" !in hidden) take("inbox.json", 0)
        val boxes = strs(cfg.optJSONArray("inboxFolders")).map { it.trim() }.filter { it.isNotEmpty() && !it.equals("INBOX", true) }.distinct().take(31)
        boxes.forEachIndexed { i, b ->
            if (decodeBox(b) in hidden) return@forEachIndexed
            val h = MessageDigest.getInstance("SHA-256").digest(b.toByteArray()).take(6).joinToString("") { "%02x".format(it) }
            take("box-$h.json", i + 1L)
        }
        return out.sortedByDescending { it.ts }
    }
}

object Widgets {
    /** 界面开着时，小组件上打了勾就告诉它 */
    @Volatile
    var onChecked: (() -> Unit)? = null

    private val classes = listOf(MainWidget::class.java, SmallWidget::class.java)
    private fun ids(ctx: Context, c: Class<*>) = AppWidgetManager.getInstance(ctx)?.getAppWidgetIds(ComponentName(ctx, c)) ?: IntArray(0)
    fun any(ctx: Context) = try { classes.any { ids(ctx, it).isNotEmpty() } } catch (_: Exception) { false }

    /** 重画桌面上所有小组件。要读文件，别在主线程调 */
    @Synchronized
    fun refresh(ctx: Context, keep: String? = null) {
        try {
            val am = AppWidgetManager.getInstance(ctx) ?: return
            if (!any(ctx)) return
            val s = Snapshot(ctx, keep)
            for (id in ids(ctx, MainWidget::class.java)) am.updateAppWidget(id, main(ctx, s, height(am, id, 200)))
            for (id in ids(ctx, SmallWidget::class.java)) am.updateAppWidget(id, small(ctx, s, height(am, id, 170)))
            atMidnight(ctx)
        } catch (e: Exception) {
            Log.w("MiaoSendWidget", "refresh", e)
        }
    }

    fun refreshAsync(ctx: Context, then: () -> Unit = {}) {
        Thread { try { refresh(ctx) } finally { then() } }.start()
    }

    /** 过了零点日期和倒计时都要变 */
    private fun atMidnight(ctx: Context) {
        val c = Calendar.getInstance().apply {
            add(Calendar.DAY_OF_YEAR, 1)
            set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 5)
        }
        val pi = PendingIntent.getBroadcast(
            ctx, 2, Intent(ctx, WidgetActionReceiver::class.java), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        (ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager).set(AlarmManager.RTC, c.timeInMillis, pi)
    }

    /** 竖屏时的高度（dp）；有的桌面不给，就用默认的 */
    private fun height(am: AppWidgetManager, id: Int, def: Int): Int =
        am.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0).takeIf { it > 0 } ?: def

    // ---------------- 内容和颜色 ----------------
    class Snapshot(ctx: Context, keep: String?) {
        private val cfg = WidgetData.config(ctx)
        val todos = WidgetData.todos(ctx, keep)
        val mails = WidgetData.unread(ctx, cfg) ?: emptyList()
        val scale = maxOf(1f, ctx.resources.configuration.fontScale)
        val accent = accentOf(cfg.optString("themeColor"))

        /** 妙传里选了固定的浅色 / 深色时跟着走；null = 跟随系统（颜色由 values-night 决定） */
        val dark: Boolean? = when (cfg.optString("appearance")) { "dark" -> true; "light" -> false; else -> null }

        private fun accentOf(id: String) = Color.parseColor(
            if (Regex("^#[0-9a-fA-F]{6}$").matches(id)) id
            else when (id) { "purple" -> "#8a63d2"; "orange" -> "#ee8a2e"; "green" -> "#14a085"; "pink" -> "#e0628c"; "slate" -> "#4b5563"; else -> "#3071e1" }
        )

        fun panel(rv: RemoteViews) { dark?.let { rv.tint(R.id.mw_bg, if (it) 0xFF1A1B23 else 0xFFFFFFFF) } }
        fun text(rv: RemoteViews, id: Int) { dark?.let { rv.setTextColor(id, (if (it) 0xFFECEEF3 else 0xFF111827).toInt()) } }
        fun muted(rv: RemoteViews, id: Int) { dark?.let { rv.setTextColor(id, (if (it) 0xFF9BA0B0 else 0xFF6B7280).toInt()) } }
        fun ring(rv: RemoteViews, id: Int) { dark?.let { rv.tint(id, if (it) 0xFF5B6070 else 0xFFB4BBC9) } }
        fun line(rv: RemoteViews, id: Int) { dark?.let { rv.setImageViewResource(id, R.drawable.mw_dot); rv.tint(id, if (it) 0xFF2E303A else 0xFFECEEF2) } }
    }

    private fun RemoteViews.tint(id: Int, color: Long) = setInt(id, "setColorFilter", color.toInt())
    private fun RemoteViews.tint(id: Int, color: Int) = setInt(id, "setColorFilter", color)

    private const val RED = 0xFFEF4444.toInt()
    private const val AMBER = 0xFFF59E0B.toInt()

    /** 倒计时文字和颜色，和待办页一致 */
    private fun due(day: Int, accent: Int): Pair<String, Int> = when {
        day < 0 -> "逾期 ${-day} 天" to RED
        day == 0 -> "今天" to RED
        day == 1 -> "明天" to RED
        day <= 3 -> "$day 天" to AMBER
        else -> "$day 天" to accent
    }

    // ---------------- 点击 ----------------
    private fun open(ctx: Context, what: JSONObject): PendingIntent? {
        val i = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName) ?: return null
        // data 只用来让每个点击目标各有一个 PendingIntent
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .setData(Uri.fromParts("miaosend", what.toString(), null))
            .putExtra(Notify.EXTRA_OPEN, what.toString())
        return PendingIntent.getActivity(ctx, 0, i, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }

    private fun kind(k: String) = JSONObject().put("kind", k)

    private fun check(ctx: Context, t: WTodo): PendingIntent {
        val i = Intent(ctx, WidgetActionReceiver::class.java)
            .setAction(WidgetActionReceiver.CHECK)
            .setData(Uri.fromParts("miaosend", "${t.id}/${!t.done}", null))
            .putExtra("id", t.id).putExtra("done", !t.done)
        return PendingIntent.getBroadcast(ctx, 0, i, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }

    // ---------------- 画 ----------------
    private fun fillTodos(ctx: Context, s: Snapshot, rv: RemoteViews, rows: Int, small: Boolean) {
        rv.removeAllViews(R.id.mw_rows)
        val list = s.todos.take(rows)
        rv.setViewVisibility(R.id.mw_empty, if (list.isEmpty()) View.VISIBLE else View.GONE)
        rv.tint(R.id.mw_empty_icon, s.accent)
        s.muted(rv, R.id.mw_empty_text)
        for (t in list) {
            val layout = when {
                small && t.done -> R.layout.miaosend_widget_small_row_done
                small -> R.layout.miaosend_widget_small_row
                t.done -> R.layout.miaosend_widget_row_done
                else -> R.layout.miaosend_widget_row
            }
            val r = RemoteViews(ctx.packageName, layout)
            if (t.done) {
                r.setTextViewText(R.id.mw_title, SpannableString(t.title).apply { setSpan(StrikethroughSpan(), 0, length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE) })
                s.muted(r, R.id.mw_title)
                r.tint(R.id.mw_tick_icon, s.accent)
            } else {
                r.setTextViewText(R.id.mw_title, t.title)
                s.text(r, R.id.mw_title)
                s.ring(r, R.id.mw_tick_icon)
                val d = t.day?.let { due(it, s.accent) }
                if (d != null && t.day <= 3) r.tint(R.id.mw_tick_icon, d.second)
                if (!small) {
                    r.setTextViewText(R.id.mw_due, d?.first ?: "")
                    r.setViewVisibility(R.id.mw_due, if (d == null) View.GONE else View.VISIBLE)
                    if (d != null) r.setTextColor(R.id.mw_due, d.second)
                }
            }
            r.setOnClickPendingIntent(R.id.mw_tick, check(ctx, t))
            r.setOnClickPendingIntent(R.id.mw_row, open(ctx, kind("todo").put("id", t.id)))
            rv.addView(R.id.mw_rows, r)
        }
    }

    private fun softButton(rv: RemoteViews, bg: Int, icon: Int, accent: Int) {
        rv.tint(bg, accent)
        rv.setInt(bg, "setImageAlpha", 32)
        rv.tint(icon, accent)
    }

    private fun main(ctx: Context, s: Snapshot, h: Int): RemoteViews {
        val rv = RemoteViews(ctx.packageName, R.layout.miaosend_widget_main)
        val now = Calendar.getInstance()
        s.panel(rv)
        rv.setTextViewText(R.id.mw_day, "${now.get(Calendar.MONTH) + 1}月${now.get(Calendar.DAY_OF_MONTH)}日")
        s.text(rv, R.id.mw_day)
        rv.setTextViewText(R.id.mw_week, "周" + "日一二三四五六"[now.get(Calendar.DAY_OF_WEEK) - 1])
        s.muted(rv, R.id.mw_week)
        rv.tint(R.id.mw_add_bg, s.accent)
        softButton(rv, R.id.mw_send_bg, R.id.mw_send_icon, s.accent)

        // 高度怎么分：待办优先，够高才在下面放未读邮件；待办少时多放几封
        val row = 38 * maxOf(1f, s.scale / 1.4f)
        val mail = 48 * maxOf(1f, s.scale / 1.2f)
        val room = h - 72f
        val n = if (s.mails.isEmpty() || h < 200) 0 else {
            val base = if (h < 300) 1 else if (h < 400) 2 else 3
            val spare = ((room - 9 - row * maxOf(1, s.todos.size)) / mail).toInt()
            minOf(s.mails.size, maxOf(base, minOf(spare, 6)))
        }
        val rows = ((room - (if (n > 0) 9 + mail * n else 0f)) / row).toInt().coerceAtLeast(1)
        fillTodos(ctx, s, rv, rows, false)

        rv.setViewVisibility(R.id.mw_unread, if (s.mails.isEmpty()) View.GONE else View.VISIBLE)
        rv.setTextViewText(R.id.mw_unread_n, if (s.mails.size > 99) "99+" else s.mails.size.toString())
        rv.setTextColor(R.id.mw_unread_n, s.accent)
        softButton(rv, R.id.mw_unread_bg, R.id.mw_unread_icon, s.accent)

        rv.setViewVisibility(R.id.mw_mails, if (n > 0) View.VISIBLE else View.GONE)
        s.line(rv, R.id.mw_line)
        rv.removeAllViews(R.id.mw_mail_rows)
        for (m in s.mails.take(n)) {
            val r = RemoteViews(ctx.packageName, R.layout.miaosend_widget_mail)
            r.tint(R.id.mw_avatar, avatarColor(m.from))
            val name = m.from.trim()
            r.setTextViewText(R.id.mw_initial, if (name.isEmpty()) "?" else name.substring(0, name.offsetByCodePoints(0, 1)))
            r.setTextViewText(R.id.mw_from, m.from)
            r.setTextViewText(R.id.mw_time, mailTime(m.ts))
            r.setTextViewText(R.id.mw_subject, m.subject)
            s.text(r, R.id.mw_from)
            s.muted(r, R.id.mw_time)
            s.muted(r, R.id.mw_subject)
            r.setOnClickPendingIntent(R.id.mw_mail, open(ctx, kind("mail").put("uid", m.uid)))
            rv.addView(R.id.mw_mail_rows, r)
        }

        rv.setOnClickPendingIntent(R.id.mw_bg, open(ctx, kind("todos")))
        rv.setOnClickPendingIntent(R.id.mw_date, open(ctx, kind("cal")))
        rv.setOnClickPendingIntent(R.id.mw_unread, open(ctx, kind("inbox")))
        rv.setOnClickPendingIntent(R.id.mw_send, open(ctx, kind("send")))
        rv.setOnClickPendingIntent(R.id.mw_add, open(ctx, kind("newTodo")))
        return rv
    }

    private fun small(ctx: Context, s: Snapshot, h: Int): RemoteViews {
        val rv = RemoteViews(ctx.packageName, R.layout.miaosend_widget_small)
        val now = Calendar.getInstance()
        s.panel(rv)
        rv.setTextViewText(R.id.mw_day, now.get(Calendar.DAY_OF_MONTH).toString())
        s.text(rv, R.id.mw_day)
        rv.setTextViewText(R.id.mw_week, "周" + "日一二三四五六"[now.get(Calendar.DAY_OF_WEEK) - 1])
        rv.setTextColor(R.id.mw_week, s.accent)
        rv.tint(R.id.mw_add_bg, s.accent)
        fillTodos(ctx, s, rv, ((h - 64) / (32 * maxOf(1f, s.scale / 1.3f))).toInt().coerceAtLeast(1), true)
        rv.setOnClickPendingIntent(R.id.mw_bg, open(ctx, kind("todos")))
        rv.setOnClickPendingIntent(R.id.mw_date, open(ctx, kind("cal")))
        rv.setOnClickPendingIntent(R.id.mw_add, open(ctx, kind("newTodo")))
        return rv
    }

    private val AVATARS = listOf("#3071e1", "#8a63d2", "#14a085", "#ee8a2e", "#e0628c", "#0ea5e9", "#64748b")

    /** 头像颜色、时间写法和邮件列表一致（src/util.js） */
    private fun avatarColor(name: String): Int {
        var sum = 0
        var i = 0
        while (i < name.length) { sum += name[i].code; i += Character.charCount(name.codePointAt(i)) }
        return Color.parseColor(AVATARS[sum % AVATARS.size])
    }

    private fun mailTime(ts: Long): String {
        val c = Calendar.getInstance().apply { timeInMillis = ts * 1000 }
        val t = Calendar.getInstance()
        fun same(a: Calendar, b: Calendar) = a.get(Calendar.YEAR) == b.get(Calendar.YEAR) && a.get(Calendar.DAY_OF_YEAR) == b.get(Calendar.DAY_OF_YEAR)
        if (same(c, t)) return "%02d:%02d".format(c.get(Calendar.HOUR_OF_DAY), c.get(Calendar.MINUTE))
        t.add(Calendar.DAY_OF_YEAR, -1)
        return if (same(c, t)) "昨天" else "${c.get(Calendar.MONTH) + 1}月${c.get(Calendar.DAY_OF_MONTH)}日"
    }
}

/** 点勾、零点换日 */
class WidgetActionReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        val app = ctx.applicationContext
        val id = intent.getStringExtra("id")
        val pending = goAsync()
        Thread {
            try {
                if (intent.action == CHECK && id != null) WidgetData.setOp(app, id, intent.getBooleanExtra("done", true))
                Widgets.refresh(app, id)
                if (id != null) {
                    // 划掉后先停一会儿，点错了能马上点回来，然后再排到最后
                    Thread.sleep(3000)
                    Widgets.refresh(app)
                    Widgets.onChecked?.invoke()
                }
            } finally { pending.finish() }
        }.start()
    }

    companion object { const val CHECK = "com.miaosend.WIDGET_CHECK" }
}

abstract class BaseWidget : AppWidgetProvider() {
    private fun redraw(ctx: Context) {
        val pending = goAsync()
        Widgets.refreshAsync(ctx.applicationContext) { pending?.finish() }
    }
    override fun onUpdate(ctx: Context, am: AppWidgetManager, ids: IntArray) = redraw(ctx)
    override fun onAppWidgetOptionsChanged(ctx: Context, am: AppWidgetManager, id: Int, o: Bundle?) = redraw(ctx)
}

/** 待办 + 未读邮件 */
class MainWidget : BaseWidget()

/** 只有待办的小号 */
class SmallWidget : BaseWidget()
