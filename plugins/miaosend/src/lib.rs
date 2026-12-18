//! 妙传安卓端的原生能力（Kotlin 在 android/ 下）：
//! 待办写进手机日历（由手机日历负责提醒）、接收“分享到妙传”的文件、选文件、打开/分享附件。
//! 界面通过外壳里的 `android_call` 命令转到这里。
use serde_json::Value;
use tauri::{plugin::{Builder, PluginHandle, TauriPlugin}, Manager, Runtime};

pub struct Native<R: Runtime>(pub PluginHandle<R>);

impl<R: Runtime> Native<R> {
    pub fn call(&self, method: &str, args: Value) -> Result<Value, String> {
        self.0.run_mobile_plugin::<Value>(method, args).map_err(|e| e.to_string())
    }
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("miaosend")
        .setup(|app, api| {
            #[cfg(target_os = "android")]
            {
                let handle = api.register_android_plugin("com.miaosend.plugin", "MiaoSendPlugin")?;
                app.manage(Native(handle));
            }
            #[cfg(not(target_os = "android"))]
            let _ = (app, api);
            Ok(())
        })
        .build()
}
