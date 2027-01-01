use super::{Bridge,Reply,text,cdp_webview,set_webview_guards};
use serde_json::{json,Value};
use std::{collections::HashMap,sync::{Arc,Mutex,atomic::{AtomicU64,Ordering}}};
use tauri::{AppHandle,Manager,PhysicalPosition,PhysicalSize,Webview,WebviewUrl,WebviewWindowBuilder};
use tauri::webview::{WebviewBuilder,NewWindowResponse,DownloadEvent};

#[derive(Default)]
pub struct DmState { sessions:Mutex<HashMap<String,Arc<AtomicU64>>>, scripts:Mutex<HashMap<String,String>> }
// After the engine restarts, no private chat view is open any more.
impl DmState{pub fn clear(&self){self.sessions.lock().unwrap().clear();self.scripts.lock().unwrap().clear();}}
static POPUP:AtomicU64=AtomicU64::new(1);
fn service_host(service:&str)->Option<&'static str>{
 match service{"muse"=>Some("muse.ai"),"gemini"=>Some("gemini.google.com"),"chatgpt"=>Some("chatgpt.com"),"claude"=>Some("claude.ai"),_=>None}
}
fn host_matches(h:&str,s:&str)->bool{h==s||h.ends_with(&format!(".{s}"))}
fn nav_allowed(service:&str,u:&tauri::Url)->bool{
 if u.as_str()=="about:blank"{return true}
 if u.scheme()!="https"||u.port().is_some()||!u.username().is_empty()||u.password().is_some(){return false}
 let Some(h)=u.host_str() else{return false};
 if Some(h)==service_host(service){return true}
 if matches!(h,"accounts.google.com"|"appleid.apple.com"|"login.microsoftonline.com"|"login.live.com"){return true}
 match service{
  "muse"=>["meta.com","facebook.com","muse.ai","muse.com","museai.com"].iter().any(|s|host_matches(h,s)),
  "chatgpt"=>host_matches(h,"openai.com")||host_matches(h,"chatgpt.com"),
  "claude"=>host_matches(h,"claude.ai")||host_matches(h,"anthropic.com"),
  "gemini"=>h=="gemini.google.com",
  _=>false
 }
}
fn label(id:&str)->Result<String,String>{
 if id.is_empty()||id.len()>100||!id.chars().all(|c|c.is_ascii_lowercase()||c.is_ascii_digit()||c=='-'){return Err("Invalid DM account".into())}
 Ok(format!("native-dm-{id}"))
}
fn dm_view(app:&AppHandle,id:&str)->Result<Webview,String>{app.get_webview(&label(id)?).ok_or("DM view is not active".into())}
fn rectangle(app:&AppHandle,p:&Value)->Result<(PhysicalPosition<i32>,PhysicalSize<u32>),String>{
 let w=app.get_window("main").ok_or("Main window unavailable")?;
 let size=w.inner_size().map_err(|e|e.to_string())?;
 let n=|k:&str|p[k].as_u64().ok_or_else(||format!("Invalid DM bounds: {k}"));
 let x=n("x")?;let y=n("y")?;let width=n("width")?;let height=n("height")?;
 if width<80||height<80||x>=size.width as u64||y>=size.height as u64{return Err("Invalid DM panel bounds".into())}
 let width=width.min(size.width as u64-x);let height=height.min(size.height as u64-y);
 if width<80||height<80{return Err("DM panel is too small".into())}
 Ok((PhysicalPosition::new(x as i32,y as i32),PhysicalSize::new(width as u32,height as u32)))
}
fn download_allowed(u:&tauri::Url)->bool{
 if u.scheme()=="blob"{return tauri::Url::parse(u.path()).ok().map(|u|download_allowed(&u)).unwrap_or(false)}
 u.scheme()=="https"&&u.host_str().is_some()&&u.username().is_empty()&&u.password().is_none()
}
async fn configure_script(app:&AppHandle,w:&Webview,label:&str,source:&str)->Result<(),String>{
 if source.len()>300000{return Err("DM script too large".into())}
 let old=app.state::<DmState>().scripts.lock().unwrap().get(label).cloned();
 if let Some(old)=old{cdp_webview(w.clone(),"Page.removeScriptToEvaluateOnNewDocument".into(),json!({"identifier":old})).await?;app.state::<DmState>().scripts.lock().unwrap().remove(label);}
 let r=cdp_webview(w.clone(),"Page.addScriptToEvaluateOnNewDocument".into(),json!({"source":source})).await?;
 let identifier=r["identifier"].as_str().ok_or("DM initialization script missing identifier")?.to_string();
 app.state::<DmState>().scripts.lock().unwrap().insert(label.to_owned(),identifier);
 let r=cdp_webview(w.clone(),"Runtime.evaluate".into(),json!({"expression":source,"returnByValue":true})).await?;
 if r.get("exceptionDetails").is_some(){return Err("DM initialization failed".into())}
 Ok(())
}
pub async fn native_dm(app:AppHandle,b:Arc<Bridge>,method:&str,p:Value)->Reply{
 let id=text(&p,"id")?;let label=label(id)?;
 match method{
 "dm-create"=>{
   if app.get_webview(&label).is_some(){return Ok(json!(true))}
   let service=text(&p,"service")?.to_string();if service_host(&service).is_none(){return Err("Invalid DM provider".into())}
   let url=tauri::Url::parse(text(&p,"url")?).map_err(|e|e.to_string())?;
   if url.host_str()!=service_host(&service)||!nav_allowed(&service,&url){return Err("Invalid DM start URL".into())}
   let(position,size)=rectangle(&app,&p["rect"])?;
   let profile=b.root.join("profiles").join(format!("member-{id}"));std::fs::create_dir_all(&profile).map_err(|e|e.to_string())?;
   let progress=Arc::new(AtomicU64::new(0));let dl=progress.clone();
   let nav_service=service.clone();let popup_service=service.clone();let popup_profile=profile.clone();let popup_app=app.clone();let popup_parent=label.clone();
   let builder=WebviewBuilder::new(&label,WebviewUrl::External("about:blank".parse().unwrap()))
      .data_directory(profile).focused(false)
      .on_navigation(move|u|nav_allowed(&nav_service,u))
      .on_new_window(move|u,features|{
        if !nav_allowed(&popup_service,&u)||popup_app.get_webview(&popup_parent).is_none(){return NewWindowResponse::Deny}
        let provider=popup_service.clone();let pop_label=format!("native-dm-popup-{}",POPUP.fetch_add(1,Ordering::Relaxed));
        let title=match provider.as_str(){"muse"=>"Muse","gemini"=>"Gemini","chatgpt"=>"ChatGPT","claude"=>"Claude",_=>"AI"};
        match WebviewWindowBuilder::new(&popup_app,pop_label,WebviewUrl::External("about:blank".parse().unwrap()))
          .window_features(features).title(title).inner_size(780.,760.).data_directory(popup_profile.clone())
          .on_navigation(move|u|nav_allowed(&provider,u))
          .on_new_window(|_,_|NewWindowResponse::Deny)
          .on_download(|_,e|match e{DownloadEvent::Requested{url,..}=>download_allowed(&url),_=>true}).build(){
          Ok(window)=>NewWindowResponse::Create{window},Err(_)=>NewWindowResponse::Deny
        }
      })
      .on_download(move|_,event|match event{
        DownloadEvent::Requested{url,..}=>{if !download_allowed(&url){return false}dl.fetch_add(1,Ordering::Relaxed);true},
        DownloadEvent::Finished{..}=>{let _=dl.fetch_update(Ordering::Relaxed,Ordering::Relaxed,|n|Some(n.saturating_sub(1)));true},
        _=>true
      });
   let main=app.get_window("main").ok_or("Main window unavailable")?;
   let w=main.add_child(builder,position,size).map_err(|e|e.to_string())?;
   if let Err(e)=set_webview_guards(&w,None).await{let _=w.close();return Err(e)}
   if let Some(source)=p["boot"].as_str(){if let Err(e)=configure_script(&app,&w,&label,source).await{let _=w.close();return Err(e)}}
   if let Err(e)=w.navigate(url){let _=w.close();return Err(e.to_string())}
   app.state::<DmState>().sessions.lock().unwrap().insert(label,progress);
   Ok(json!(true))
 },
 "dm-configure"=>{let w=dm_view(&app,id)?;configure_script(&app,&w,&label,text(&p,"source")?).await?;Ok(json!(true))},
 "dm-layout"=>{let w=dm_view(&app,id)?;let(position,size)=rectangle(&app,&p["rect"])?;w.set_position(position).map_err(|e|e.to_string())?;w.set_size(size).map_err(|e|e.to_string())?;w.show().map_err(|e|e.to_string())?;Ok(json!(true))},
 "dm-hide"=>{if let Ok(w)=dm_view(&app,id){w.hide().map_err(|e|e.to_string())?;}Ok(json!(true))},
 "dm-sleep"=>{if app.webviews().keys().any(|k|k.starts_with("native-dm-popup-")){return Ok(json!(false))}let state=app.state::<DmState>();if state.sessions.lock().unwrap().get(&label).map(|d|d.load(Ordering::Relaxed)>0).unwrap_or(true){return Ok(json!(false))}let w=dm_view(&app,id)?;w.close().map_err(|e|e.to_string())?;state.sessions.lock().unwrap().remove(&label);state.scripts.lock().unwrap().remove(&label);Ok(json!(true))},
 "dm-close"=>{if let Ok(w)=dm_view(&app,id){w.close().map_err(|e|e.to_string())?;}app.state::<DmState>().sessions.lock().unwrap().remove(&label);app.state::<DmState>().scripts.lock().unwrap().remove(&label);Ok(json!(true))},
 "dm-url"=>{let w=dm_view(&app,id)?;Ok(json!(w.url().map_err(|e|e.to_string())?.as_str()))},
 "dm-downloads"=>{let n=app.state::<DmState>().sessions.lock().unwrap().get(&label).map(|d|d.load(Ordering::Relaxed)).unwrap_or(0);Ok(json!(n))},
 "dm-evaluate"=>{let w=dm_view(&app,id)?;let expression=text(&p,"expression")?;let r=cdp_webview(w,"Runtime.evaluate".into(),json!({"expression":expression,"returnByValue":true,"awaitPromise":true})).await?;if r.get("exceptionDetails").is_some(){return Err("DM page probe failed".into())}Ok(r["result"]["value"].clone())},
 _=>Err("Unknown DM operation".into())
 }
}
#[cfg(test)]
mod tests{
 use super::*;
 #[test] fn provider_navigation(){assert!(nav_allowed("claude",&"https://accounts.google.com/o/oauth2/auth".parse().unwrap()));assert!(nav_allowed("muse",&"https://muse.ai/thread/new".parse().unwrap()));for bad in ["http://muse.ai/","https://muse.ai.evil.com/","https://muse.ai@evil.com","https://tauri.localhost/","file:///C:/Users/"]{assert!(!nav_allowed("muse",&bad.parse().unwrap()))}}
 #[test] fn account_label(){assert_eq!(label("a-123").unwrap(),"native-dm-a-123");assert!(label("../main").is_err());assert!(label("").is_err())}
}