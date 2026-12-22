// 小组件检查用的小应用：直接编译插件里的小组件代码，自己当“桌面”把小组件摆出来截图。不随妙传发布。
plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val plugin = "../../../plugins/miaosend/android/src/main"

// 只要小组件和通知这两份代码，插件主类依赖 Tauri，这里编不了
val pluginSrc = layout.buildDirectory.dir("plugin-src").get().asFile
copy {
    from("$plugin/java") { exclude("**/MiaoSendPlugin.kt") }
    into(pluginSrc)
}

android {
    namespace = "com.miaosend.plugin"
    compileSdk = 36
    defaultConfig {
        applicationId = "com.miaosend.check"
        minSdk = 24
        targetSdk = 36
        versionCode = 1
        versionName = "1"
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_1_8
        targetCompatibility = JavaVersion.VERSION_1_8
    }
    kotlinOptions { jvmTarget = "1.8" }
    sourceSets["main"].apply {
        java.srcDirs("src/main/java", pluginSrc)
        res.srcDirs("$plugin/res")
    }
    lint { checkReleaseBuilds = false }
}

dependencies { implementation("androidx.core:core-ktx:1.9.0") }
