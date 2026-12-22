package com.miaosend.check

import android.app.Activity
import android.appwidget.AppWidgetHost
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Intent
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.util.Log
import android.widget.FrameLayout
import com.miaosend.plugin.Notify
import com.miaosend.plugin.Widgets
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.Calendar

/**
 * 假桌面。参数：
 * pkg  小组件来自哪个应用（默认自己）
 * items "main:0:0:360:200,small:0:220:170:180"（类型:左:上:宽:高，单位 dp）
 * seed 0..n 用哪一组假数据；theme / mode 写进假配置
 */
class HostActivity : Activity() {
    private val host by lazy { AppWidgetHost(this, 77) }

    override fun onCreate(b: Bundle?) {
        super.onCreate(b)
        show(intent)
    }

    override fun onNewIntent(i: Intent) {
        super.onNewIntent(i)
        Log.i("WidgetCheck", "open=" + i.getStringExtra(Notify.EXTRA_OPEN))
        if (i.hasExtra("items")) show(i)
    }

    private fun show(i: Intent) {
        val pkg = i.getStringExtra("pkg") ?: packageName
        if (pkg == packageName) seed(i.getStringExtra("seed") ?: "full", i.getStringExtra("theme") ?: "blue", i.getStringExtra("mode") ?: "system")
        val root = FrameLayout(this)
        root.background = GradientDrawable(GradientDrawable.Orientation.TL_BR, intArrayOf(0xFF7FA6D6.toInt(), 0xFFC9B7DD.toInt(), 0xFFF0C9B0.toInt()))
        setContentView(root)
        host.deleteHost()
        host.startListening()
        val am = AppWidgetManager.getInstance(this)
        val d = resources.displayMetrics.density
        for (it in (i.getStringExtra("items") ?: "main:0:0:360:200").split(",")) {
            val (kind, x, y, w, h) = it.split(":")
            val cls = "com.miaosend.plugin." + if (kind == "main") "MainWidget" else "SmallWidget"
            val info = am.installedProviders.first { p -> p.provider.packageName == pkg && p.provider.className == cls }
            val id = host.allocateAppWidgetId()
            val o = Bundle().apply {
                putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, w.toInt()); putInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, w.toInt())
                putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, h.toInt()); putInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, h.toInt())
            }
            Log.i("WidgetCheck", "bind $cls " + am.bindAppWidgetIdIfAllowed(id, ComponentName(pkg, cls), o))
            val v = host.createView(applicationContext, id, info)
            v.setPadding(0, 0, 0, 0)
            root.addView(v, FrameLayout.LayoutParams((w.toInt() * d).toInt(), (h.toInt() * d).toInt()).apply {
                leftMargin = (x.toInt() * d).toInt(); topMargin = ((y.toInt() + 40) * d).toInt()
            })
        }
        if (pkg == packageName) Widgets.refreshAsync(this)
    }

    private fun day(n: Int) = Calendar.getInstance().apply { add(Calendar.DAY_OF_YEAR, n) }.let { "%d-%02d-%02d".format(it.get(Calendar.YEAR), it.get(Calendar.MONTH) + 1, it.get(Calendar.DAY_OF_MONTH)) }

    private fun seed(kind: String, theme: String, mode: String) {
        val dir = File(filesDir, "data").apply { mkdirs() }
        Notify.prefs(this).edit().putString("data", dir.path).commit()
        getSharedPreferences("miaosend_widget", 0).edit().clear().commit()
        fun todo(id: String, title: String, ddl: String, done: Boolean = false, nodes: JSONArray = JSONArray()) = JSONObject()
            .put("id", id).put("title", title).put("ddl", ddl).put("done", done).put("nodes", nodes)
            .put("doneAt", if (done) System.currentTimeMillis() else JSONObject.NULL).put("createdAt", 1)
        val t = JSONArray()
        if (kind != "empty") {
            t.put(todo("a", "报送年度工程咨询项目总结材料", day(0)))
            t.put(todo("b", "合同评审意见反馈", day(-2)))
            t.put(todo("c", "安全培训签到表", day(3)))
        }
        if (kind == "few") t.put(todo("f", "提交差旅报销", day(1), done = true))
        if (kind == "full") {
            t.put(todo("d", "整理项目档案", day(20), nodes = JSONArray().put(JSONObject().put("id", "n").put("title", "交初稿").put("date", day(6)).put("done", false))))
            t.put(todo("e", "买打印纸", ""))
            t.put(todo("f", "提交差旅报销", day(1), done = true))
        }
        File(dir, "todos.json").writeText(t.toString())
        File(dir, "config.json").writeText(
            JSONObject().put("themeColor", theme).put("appearance", mode).put("inboxEnabled", true).put("mailDir", "")
                .put("inboxFolders", JSONArray().put("&XeVPXA-TOP")).toString()
        )
        val now = System.currentTimeMillis() / 1000
        fun mail(uid: Long, from: String, subject: String, ago: Int, seen: Boolean = false) = JSONObject()
            .put("uid", uid).put("fromName", from).put("subject", subject).put("ts", now - ago).put("seen", seen)
        val m = File(dir, "mail/.miaosend").apply { mkdirs() }
        val none = kind == "empty"
        File(m, "inbox.json").writeText(JSONObject().put("items", if (none) JSONArray() else JSONArray()
            .put(mail(9, "李主任", "关于召开年终项目协调会的通知", 600))
            .put(mail(8, "已读的人", "这封已读，不该出现", 1200, true))
            .put(mail(7, "财务部", "十二月报销截止时间提醒", 90000))).toString())
        // “工作TOP”文件夹：文件名和 mailcore 的 folder_key 一致
        val h = java.security.MessageDigest.getInstance("SHA-256").digest("&XeVPXA-TOP".toByteArray()).take(6).joinToString("") { "%02x".format(it) }
        File(m, "box-$h.json").writeText(JSONObject().put("items", if (none) JSONArray() else JSONArray()
            .put(mail(1234567890, "Zhang Wei", "图纸会审纪要（第三版）", 5400))).toString())
    }
}
