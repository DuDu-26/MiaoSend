package com.miaosend.plugin

import android.Manifest
import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.CalendarContract
import android.provider.OpenableColumns
import android.provider.Settings
import android.webkit.MimeTypeMap
import android.webkit.WebView
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.ActivityResult
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.content.FileProvider
import androidx.lifecycle.Lifecycle
import app.tauri.PermissionState
import app.tauri.annotation.ActivityCallback
import app.tauri.annotation.Command
import app.tauri.annotation.Permission
import app.tauri.annotation.PermissionCallback
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import org.json.JSONObject
import java.io.File
import java.util.TimeZone

/** 附件交给别的应用打开 / 分享时用的 FileProvider（和外壳自带的那个分开，避免清单合并冲突） */
class MiaoSendFileProvider : FileProvider()

@TauriPlugin(
    permissions = [
        Permission(strings = [Manifest.permission.READ_CALENDAR, Manifest.permission.WRITE_CALENDAR], alias = "calendar"),
        Permission(strings = [Manifest.permission.POST_NOTIFICATIONS], alias = "notify"),
    ]
)
class MiaoSendPlugin(private val activity: Activity) : Plugin(activity) {
    private val ctx: Context get() = activity.applicationContext

    // ---------------- 分享到妙传 ----------------
    private val sharedLock = Object()
    private val sharedFiles = mutableListOf<String>()
    private var sharedText = ""
    private var copying = 0

    private var webView: WebView? = null
    private var insets = intArrayOf(0, 0, 0, 0) // 上、下、键盘、左右（CSS 像素）

    override fun load(webView: WebView) {
        this.webView = webView
        Notify.resumed = (activity as? ComponentActivity)?.lifecycle?.currentState?.isAtLeast(Lifecycle.State.RESUMED) ?: true
        handleIntent(activity.intent)
        Widgets.onChecked = { webView.post { webView.evaluateJavascript("window.__miaosendChecked && window.__miaosendChecked()", null) } }
        // 全面屏：内容画到状态栏和导航栏下面，把这两块的高度告诉界面（--sat / --sab / --kb）
        ViewCompat.setOnApplyWindowInsetsListener(webView) { v, ins ->
            val d = v.resources.displayMetrics.density
            val bars = ins.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            val ime = ins.getInsets(WindowInsetsCompat.Type.ime())
            insets = intArrayOf((bars.top / d).toInt(), (bars.bottom / d).toInt(), (ime.bottom / d).toInt(), (maxOf(bars.left, bars.right) / d).toInt())
            pushInsets()
            ViewCompat.onApplyWindowInsets(v, ins)
        }
        ViewCompat.requestApplyInsets(webView)
        // 返回键：先让界面处理（关弹窗、回上一页），界面不处理时退到后台而不是关掉
        (activity as? ComponentActivity)?.onBackPressedDispatcher?.addCallback(activity, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                webView.evaluateJavascript("(function(){try{return !!(window.__miaosendBack && window.__miaosendBack())}catch(e){return false}})()") { r ->
                    if (r != "true") activity.moveTaskToBack(true)
                }
            }
        })
    }

    private fun pushInsets() {
        val (t, b, k, s) = insets.toList()
        webView?.post {
            webView?.evaluateJavascript(
                "(function(){if(window.__miaosendInsets){window.__miaosendInsets($t,$b,$k,$s);return}var r=document.documentElement.style;r.setProperty('--sat','${t}px');r.setProperty('--sab','${b}px');})()", null
            )
        }
    }

    @Command
    fun insets(invoke: Invoke) {
        pushInsets()
        invoke.resolve(JSObject().put("top", insets[0]).put("bottom", insets[1]).put("keyboard", insets[2]).put("side", insets[3]))
    }

    override fun onNewIntent(intent: Intent) {
        handleIntent(intent)
    }

    @Suppress("DEPRECATION")
    private fun handleIntent(intent: Intent?) {
        if (intent == null) return
        takeOpenExtra(intent)
        val action = intent.action
        if (action != Intent.ACTION_SEND && action != Intent.ACTION_SEND_MULTIPLE) return
        val uris = mutableListOf<Uri>()
        if (action == Intent.ACTION_SEND) {
            (intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM))?.let { uris.add(it) }
        } else {
            intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM)?.let { uris.addAll(it) }
        }
        val text = intent.getStringExtra(Intent.EXTRA_TEXT) ?: ""
        // 处理过就清掉，屏幕旋转等重建时不再重复收
        intent.action = Intent.ACTION_MAIN
        intent.removeExtra(Intent.EXTRA_STREAM)
        intent.removeExtra(Intent.EXTRA_TEXT)
        synchronized(sharedLock) {
            if (text.isNotBlank() && uris.isEmpty()) sharedText = if (sharedText.isEmpty()) text else sharedText + "\n" + text
            copying++
        }
        Thread {
            val paths = copyIn(uris, "shared")
            synchronized(sharedLock) {
                sharedFiles.addAll(paths)
                copying--
            }
        }.start()
    }

    /** 界面每次回到前台时来取：分享过来的文件已复制到应用目录，返回路径 */
    @Command
    fun takeShared(invoke: Invoke) {
        val r = JSObject()
        synchronized(sharedLock) {
            r.put("files", JSArray(sharedFiles.toList()))
            r.put("text", sharedText)
            r.put("busy", copying > 0)
            sharedFiles.clear()
            sharedText = ""
        }
        invoke.resolve(r)
    }

    private fun displayName(uri: Uri): String {
        var name: String? = null
        try {
            ctx.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
                if (c.moveToFirst()) name = c.getString(0)
            }
        } catch (_: Exception) {
        }
        if (name.isNullOrBlank()) name = uri.lastPathSegment?.substringAfterLast('/')
        if (name.isNullOrBlank()) name = "文件"
        return name!!.replace(Regex("[\\\\/:*?\"<>|]"), "_")
    }

    /** 把 content:// 文件复制到缓存目录（邮件核心只认普通路径） */
    private fun copyIn(uris: List<Uri>, sub: String): List<String> {
        if (uris.isEmpty()) return emptyList()
        val dir = File(ctx.cacheDir, "$sub/${System.currentTimeMillis()}")
        dir.mkdirs()
        val out = mutableListOf<String>()
        for (u in uris) {
            try {
                var f = File(dir, displayName(u))
                var i = 1
                while (f.exists()) {
                    val n = f.nameWithoutExtension.substringBeforeLast(" (")
                    val ext = if (f.extension.isEmpty()) "" else ".${f.extension}"
                    f = File(dir, "$n (${i++})$ext")
                }
                ctx.contentResolver.openInputStream(u)?.use { input -> f.outputStream().use { input.copyTo(it) } }
                if (f.exists()) out.add(f.absolutePath)
            } catch (_: Exception) {
            }
        }
        return out
    }

    // ---------------- 系统通知 ----------------
    private var opened: JSONObject? = null

    /** 点通知进来的：记下要打开哪一条，界面准备好后来取 */
    private fun takeOpenExtra(intent: Intent) {
        val s = intent.getStringExtra(Notify.EXTRA_OPEN) ?: return
        intent.removeExtra(Notify.EXTRA_OPEN)
        // 从“最近任务”重新打开时系统会带上旧的参数，不算点通知
        if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return
        opened = try { JSONObject(s) } catch (_: Exception) { null }
        webView?.post { webView?.evaluateJavascript("window.__miaosendOpened && window.__miaosendOpened()", null) }
    }

    @Command
    fun takeOpened(invoke: Invoke) {
        val r = JSObject()
        opened?.let { r.put("open", it) }
        opened = null
        invoke.resolve(r)
    }

    override fun onResume() { Notify.resumed = true }
    override fun onPause() { Notify.resumed = false }

    /** 启动时由外壳调用：记下目录，安排后台收信 */
    @Command
    fun backgroundInit(invoke: Invoke) {
        val a = invoke.getArgs()
        Notify.prefs(ctx).edit().putString("data", a.getString("data")).putString("cache", a.getString("cache")).apply()
        MailCheckJob.schedule(ctx)
        invoke.resolve()
    }

    @Command
    fun showNotify(invoke: Invoke) {
        val a = invoke.getArgs()
        val shown = if (a.optBoolean("onlyAway", false) && Notify.resumed) false
        else Notify.show(ctx, a.optString("channel", "send"), a.optString("key"), a.optString("title"), a.optString("body"), a.optJSONObject("open"))
        invoke.resolve(JSObject().put("shown", shown))
    }

    /** 以后的待办提醒（全部替换）：[{key,time,title,body,open}] */
    @Command
    fun setReminders(invoke: Invoke) {
        Reminders.set(ctx, invoke.getArgs().getJSONArray("items"))
        invoke.resolve()
    }

    // ---------------- 桌面小组件 ----------------
    /** 待办、邮件或外观变了：重画小组件 */
    @Command
    fun widgetRefresh(invoke: Invoke) {
        invoke.getArgs().optJSONArray("hiddenBoxes")?.let { WidgetData.setHiddenBoxes(ctx, it) }
        Widgets.refreshAsync(ctx)
        invoke.resolve()
    }

    /** 在小组件上打的勾，界面写进待办后用 widgetOpsDone 销掉 */
    @Command
    fun widgetOps(invoke: Invoke) {
        invoke.resolve(JSObject().put("ops", WidgetData.ops(ctx)))
    }

    @Command
    fun widgetOpsDone(invoke: Invoke) {
        WidgetData.clearOps(ctx, invoke.getArgs().getJSONObject("ops"))
        Widgets.refreshAsync(ctx)
        invoke.resolve()
    }

    /** 请系统把小组件放到桌面（会弹系统确认框）；有的桌面不支持，返回 false */
    @Command
    fun widgetPin(invoke: Invoke) {
        val small = invoke.getArgs().optBoolean("small", false)
        val am = AppWidgetManager.getInstance(ctx)
        val ok = try {
            Build.VERSION.SDK_INT >= 26 && am != null && am.isRequestPinAppWidgetSupported &&
                am.requestPinAppWidget(ComponentName(ctx, if (small) SmallWidget::class.java else MainWidget::class.java), null, null)
        } catch (_: Exception) { false }
        invoke.resolve(JSObject().put("ok", ok))
    }

    private fun batteryFree(): Boolean =
        (ctx.getSystemService(Context.POWER_SERVICE) as PowerManager).isIgnoringBatteryOptimizations(ctx.packageName)

    private fun notifyState() = JSObject().put("granted", Notify.allowed(ctx)).put("battery", batteryFree())

    @Command
    fun notifyPermission(invoke: Invoke) {
        val ask = invoke.getArgs().optBoolean("request", true)
        if (ask && !Notify.allowed(ctx) && Build.VERSION.SDK_INT >= 33) requestPermissionForAlias("notify", invoke, "notifyPermResult")
        else invoke.resolve(notifyState())
    }

    @PermissionCallback
    fun notifyPermResult(invoke: Invoke) {
        invoke.resolve(notifyState())
    }

    /** 打开系统设置页：what = notify（妙传的通知设置）| battery（允许后台运行） */
    @Command
    fun openSettings(invoke: Invoke) {
        val pkg = Uri.parse("package:" + ctx.packageName)
        val i = when {
            invoke.getArgs().optString("what") == "battery" -> Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, pkg)
            Build.VERSION.SDK_INT >= 26 -> Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, ctx.packageName)
            else -> Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg)
        }
        try {
            activity.startActivity(i)
        } catch (_: Exception) {
            try { activity.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg)) } catch (_: Exception) {}
        }
        invoke.resolve()
    }

    // ---------------- 选文件 ----------------
    @Command
    fun pickFiles(invoke: Invoke) {
        val i = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "*/*"
            putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
        }
        startActivityForResult(invoke, i, "pickResult")
    }

    @ActivityCallback
    fun pickResult(invoke: Invoke, result: ActivityResult) {
        val data = result.data
        val uris = mutableListOf<Uri>()
        if (result.resultCode == Activity.RESULT_OK && data != null) {
            val clip = data.clipData
            if (clip != null) for (k in 0 until clip.itemCount) uris.add(clip.getItemAt(k).uri)
            else data.data?.let { uris.add(it) }
        }
        Thread {
            val r = JSObject()
            r.put("files", JSArray(copyIn(uris, "picked")))
            invoke.resolve(r)
        }.start()
    }

    // ---------------- 打开 / 分享附件 ----------------
    private fun uriFor(path: String): Pair<Uri, String> {
        val f = File(path)
        val uri = FileProvider.getUriForFile(activity, activity.packageName + ".miaosend.files", f)
        val ext = f.extension.lowercase()
        val mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext) ?: "application/octet-stream"
        return uri to mime
    }

    @Command
    fun openFile(invoke: Invoke) {
        val path = invoke.getArgs().getString("path", "") ?: ""
        try {
            val (uri, mime) = uriFor(path)
            val i = Intent(Intent.ACTION_VIEW).setDataAndType(uri, mime).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            activity.startActivity(Intent.createChooser(i, "打开方式"))
            invoke.resolve()
        } catch (e: ActivityNotFoundException) {
            invoke.reject("手机上没有能打开这种文件的应用")
        } catch (e: Exception) {
            invoke.reject("打开失败：" + e.message)
        }
    }

    @Command
    fun shareFile(invoke: Invoke) {
        val path = invoke.getArgs().getString("path", "") ?: ""
        try {
            val (uri, mime) = uriFor(path)
            val i = Intent(Intent.ACTION_SEND).setType(mime).putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            activity.startActivity(Intent.createChooser(i, "分享"))
            invoke.resolve()
        } catch (e: Exception) {
            invoke.reject("分享失败：" + e.message)
        }
    }

    /** 当前是不是连着 Wi-Fi（附件下载策略用） */
    @Command
    fun network(invoke: Invoke) {
        val cm = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val caps = cm.getNetworkCapabilities(cm.activeNetwork)
        val r = JSObject()
        r.put("online", caps != null)
        r.put("wifi", caps?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true || caps?.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) == true)
        invoke.resolve(r)
    }

    // ---------------- 手机日历 ----------------
    private fun calendarGranted() = getPermissionState("calendar") == PermissionState.GRANTED

    @Command
    fun calendarPermission(invoke: Invoke) {
        val ask = invoke.getArgs().getBoolean("request", true)
        if (calendarGranted() || !ask) {
            invoke.resolve(JSObject().put("granted", calendarGranted()))
        } else {
            requestPermissionForAlias("calendar", invoke, "calendarPermResult")
        }
    }

    @PermissionCallback
    fun calendarPermResult(invoke: Invoke) {
        invoke.resolve(JSObject().put("granted", calendarGranted()))
    }

    private val ownAccount = "妙传"

    /** 找到或新建“妙传待办”日历（本机账户，不上传到任何云端） */
    private fun ownCalendar(color: Int): Long {
        val cr = ctx.contentResolver
        cr.query(
            CalendarContract.Calendars.CONTENT_URI, arrayOf(CalendarContract.Calendars._ID),
            "${CalendarContract.Calendars.ACCOUNT_NAME}=? AND ${CalendarContract.Calendars.ACCOUNT_TYPE}=?",
            arrayOf(ownAccount, CalendarContract.ACCOUNT_TYPE_LOCAL), null
        )?.use { c -> if (c.moveToFirst()) return c.getLong(0) }
        val uri = CalendarContract.Calendars.CONTENT_URI.buildUpon()
            .appendQueryParameter(CalendarContract.CALLER_IS_SYNCADAPTER, "true")
            .appendQueryParameter(CalendarContract.Calendars.ACCOUNT_NAME, ownAccount)
            .appendQueryParameter(CalendarContract.Calendars.ACCOUNT_TYPE, CalendarContract.ACCOUNT_TYPE_LOCAL)
            .build()
        val v = ContentValues().apply {
            put(CalendarContract.Calendars.ACCOUNT_NAME, ownAccount)
            put(CalendarContract.Calendars.ACCOUNT_TYPE, CalendarContract.ACCOUNT_TYPE_LOCAL)
            put(CalendarContract.Calendars.NAME, "miaosend")
            put(CalendarContract.Calendars.CALENDAR_DISPLAY_NAME, "妙传待办")
            put(CalendarContract.Calendars.CALENDAR_COLOR, color)
            put(CalendarContract.Calendars.CALENDAR_ACCESS_LEVEL, CalendarContract.Calendars.CAL_ACCESS_OWNER)
            put(CalendarContract.Calendars.OWNER_ACCOUNT, ownAccount)
            put(CalendarContract.Calendars.VISIBLE, 1)
            put(CalendarContract.Calendars.SYNC_EVENTS, 1)
            put(CalendarContract.Calendars.CALENDAR_TIME_ZONE, TimeZone.getDefault().id)
        }
        val created = cr.insert(uri, v) ?: throw Exception("系统日历不让新建日历")
        return ContentUris.parseId(created)
    }

    @Command
    fun calendarList(invoke: Invoke) {
        if (!calendarGranted()) { invoke.reject("没有日历权限"); return }
        val arr = JSArray()
        ctx.contentResolver.query(
            CalendarContract.Calendars.CONTENT_URI,
            arrayOf(
                CalendarContract.Calendars._ID, CalendarContract.Calendars.CALENDAR_DISPLAY_NAME,
                CalendarContract.Calendars.ACCOUNT_NAME, CalendarContract.Calendars.CALENDAR_COLOR,
                CalendarContract.Calendars.ACCOUNT_TYPE,
            ),
            "${CalendarContract.Calendars.CALENDAR_ACCESS_LEVEL}>=?", arrayOf(CalendarContract.Calendars.CAL_ACCESS_CONTRIBUTOR.toString()), null
        )?.use { c ->
            while (c.moveToNext()) {
                val own = c.getString(2) == ownAccount && c.getString(4) == CalendarContract.ACCOUNT_TYPE_LOCAL
                arr.put(JSObject().apply {
                    put("id", c.getLong(0))
                    put("name", c.getString(1) ?: "")
                    put("account", c.getString(2) ?: "")
                    put("color", String.format("#%06X", 0xFFFFFF and c.getInt(3)))
                    put("own", own)
                })
            }
        }
        invoke.resolve(JSObject().put("calendars", arr))
    }

    private fun prefs() = ctx.getSharedPreferences("miaosend_calendar", Context.MODE_PRIVATE)
    private fun loadMap(): JSONObject = try { JSONObject(prefs().getString("map", "{}")!!) } catch (_: Exception) { JSONObject() }
    private fun saveMap(m: JSONObject) { prefs().edit().putString("map", m.toString()).apply() }

    private fun deleteEvent(id: Long) {
        try { ctx.contentResolver.delete(ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, id), null, null) } catch (_: Exception) {}
    }

    private fun liveEvents(cal: Long): Set<Long> {
        val s = HashSet<Long>()
        ctx.contentResolver.query(
            CalendarContract.Events.CONTENT_URI, arrayOf(CalendarContract.Events._ID),
            "${CalendarContract.Events.CALENDAR_ID}=? AND ${CalendarContract.Events.DELETED}=0", arrayOf(cal.toString()), null
        )?.use { c -> while (c.moveToNext()) s.add(c.getLong(0)) }
        return s
    }

    /**
     * 把待办整体写进手机日历：items 是当前应有的全部日程（{key,title,note,start,end,allDay,reminders:[提前分钟]}），
     * 没变的不动，改了的更新，不在列表里的删掉。提醒由手机日历负责弹通知。
     */
    @Command
    fun calendarSync(invoke: Invoke) {
        if (!calendarGranted()) { invoke.reject("没有日历权限"); return }
        val args = invoke.getArgs()
        val color = try { android.graphics.Color.parseColor(args.getString("color", "#3071E1")) } catch (_: Exception) { 0xFF3071E1.toInt() }
        val items = args.getJSONArray("items")
        Thread {
            try {
                var cal = args.optLong("calendarId", 0L)
                if (cal <= 0L) cal = ownCalendar(color)
                val cr = ctx.contentResolver
                val map = loadMap()
                val live = liveEvents(cal)
                val seen = HashSet<String>()
                var written = 0
                for (k in 0 until items.length()) {
                    val it = items.getJSONObject(k)
                    val key = it.getString("key")
                    seen.add(key)
                    val hash = "${cal}|${it}".hashCode()
                    val old = map.optJSONObject(key)
                    val oldId = old?.optLong("id", -1L) ?: -1L
                    val sameCal = old != null && old.optLong("cal") == cal && live.contains(oldId)
                    if (sameCal && old!!.optInt("h") == hash) continue
                    val allDay = it.optBoolean("allDay", false)
                    val v = ContentValues().apply {
                        put(CalendarContract.Events.CALENDAR_ID, cal)
                        put(CalendarContract.Events.TITLE, it.optString("title"))
                        put(CalendarContract.Events.DESCRIPTION, it.optString("note"))
                        put(CalendarContract.Events.DTSTART, it.getLong("start"))
                        put(CalendarContract.Events.DTEND, it.getLong("end"))
                        put(CalendarContract.Events.ALL_DAY, if (allDay) 1 else 0)
                        put(CalendarContract.Events.EVENT_TIMEZONE, if (allDay) "UTC" else TimeZone.getDefault().id)
                        put(CalendarContract.Events.HAS_ALARM, if ((it.optJSONArray("reminders")?.length() ?: 0) > 0) 1 else 0)
                    }
                    val id: Long
                    if (sameCal) {
                        id = oldId
                        cr.update(ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, id), v, null, null)
                        cr.delete(CalendarContract.Reminders.CONTENT_URI, "${CalendarContract.Reminders.EVENT_ID}=?", arrayOf(id.toString()))
                    } else {
                        if (oldId > 0) deleteEvent(oldId)
                        val u = cr.insert(CalendarContract.Events.CONTENT_URI, v) ?: continue
                        id = ContentUris.parseId(u)
                    }
                    val rem = it.optJSONArray("reminders")
                    if (rem != null) for (j in 0 until rem.length()) {
                        cr.insert(CalendarContract.Reminders.CONTENT_URI, ContentValues().apply {
                            put(CalendarContract.Reminders.EVENT_ID, id)
                            put(CalendarContract.Reminders.MINUTES, rem.getInt(j))
                            put(CalendarContract.Reminders.METHOD, CalendarContract.Reminders.METHOD_ALERT)
                        })
                    }
                    map.put(key, JSONObject().put("id", id).put("h", hash).put("cal", cal))
                    written++
                }
                var removed = 0
                for (key in map.keys().asSequence().toList()) {
                    if (seen.contains(key)) continue
                    deleteEvent(map.getJSONObject(key).optLong("id", -1L))
                    map.remove(key)
                    removed++
                }
                saveMap(map)
                invoke.resolve(JSObject().put("calendarId", cal).put("written", written).put("removed", removed).put("total", seen.size))
            } catch (e: Exception) {
                invoke.reject("写入手机日历失败：" + e.message)
            }
        }.start()
    }

    /** 关掉“写入手机日历”时：把妙传写过的日程都删掉 */
    @Command
    fun calendarClear(invoke: Invoke) {
        if (!calendarGranted()) { invoke.resolve(JSObject().put("removed", 0)); return }
        Thread {
            val map = loadMap()
            var n = 0
            for (key in map.keys().asSequence().toList()) { deleteEvent(map.getJSONObject(key).optLong("id", -1L)); n++ }
            saveMap(JSONObject())
            invoke.resolve(JSObject().put("removed", n))
        }.start()
    }
}
