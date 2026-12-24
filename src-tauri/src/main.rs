#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use std::{collections::HashMap, io::{BufRead, BufReader, Write}, path::{Path,PathBuf}, process::{Child,ChildStdin,Command,Stdio}, sync::{Arc,Mutex}, time::Duration};
use serde_json::{json,Value};
use tauri::{AppHandle,Emitter,LogicalPosition,LogicalSize,Manager,Position,Rect,Size,WebviewBuilder,WebviewWindow,WebviewWindowBuilder,WebviewUrl,WindowBuilder,WindowEvent};
use tokio::sync::oneshot;
use base64::{Engine,engine::general_purpose::STANDARD};
use tauri_plugin_dialog::DialogExt;

mod dm; type Reply = Result<Value,String>;
struct Download { service:String, expected:String, token:String, path:PathBuf, limit:u64, claimed:bool, cancelled:bool }
fn allowed_download(service:&str,url:&tauri::Url)->bool {
 let suffixes:&[&str]=match service{
 "chatgpt"=>&["chatgpt.com","openai.com","oaiusercontent.com","blob.core.windows.net"],
 "gemini"=>&["gemini.google.com","googleusercontent.com","gstatic.com","googleapis.com"],
 "claude"=>&["claude.ai","anthropic.com","claudeusercontent.com"],
 "muse"=>&["muse.ai","muse.com","museai.com"], _=>return false};
 if url.scheme()=="blob"{return tauri::Url::parse(url.path()).ok().map(|u|allowed_download(service,&u)).unwrap_or(false)}
 url.scheme()=="https"&&url.username().is_empty()&&url.password().is_none()&&url.port().is_none()&&url.host_str().map(|h|suffixes.iter().any(|s|h==*s||h.ends_with(&format!(".{s}")))).unwrap_or(false)
}
struct Bridge { downloads: Mutex<HashMap<String,Download>>, input: Mutex<ChildStdin>, child: Mutex<Child>, pending: Mutex<HashMap<String,oneshot::Sender<Reply>>>, seq: std::sync::atomic::AtomicU64, root: PathBuf }
impl Bridge {
 fn send(&self,v:Value)->Result<(),String>{let mut i=self.input.lock().map_err(|e|e.to_string())?; writeln!(i,"{}",v).map_err(|e|e.to_string())?; i.flush().map_err(|e|e.to_string())}
}
fn text<'a>(v:&'a Value,k:&str)->Result<&'a str,String>{v[k].as_str().ok_or_else(||format!("Invalid {}",k))}
fn num(v:&Value,k:&str,d:u64)->u64{v[k].as_u64().unwrap_or(d)}
fn valid_label(s:&str)->bool{ s.starts_with("agent-")&&s.len()<100&&s.chars().all(|c|c.is_ascii_alphanumeric()||c=='-') }
fn valid_profile(s:&str)->bool{ !s.is_empty()&&s.len()<160&&s.chars().all(|c|c.is_ascii_alphanumeric()||c=='-') }
fn win(app:&AppHandle,v:&Value)->Result<WebviewWindow,String>{let id=text(v,"id")?;if !valid_label(id){return Err("Invalid account window".into())}app.get_webview_window(id).ok_or("Browser window closed".into())}
// Browser SYNERA: satu Window berisi dua webview anak — bilah alamat
// (label <id>-bar) sebagai baris tetap di atas, halaman (label <id>) di
// bawahnya. Bilah tidak pernah menimpa konten halaman.
const BROWSER_BAR_H:f64=46.0;
fn browser_window(app:&AppHandle,id:&str)->Option<tauri::Window>{app.get_window(&format!("{id}-win"))}
fn layout_browser(app:&AppHandle,id:&str){
 if let Some(w)=browser_window(app,id){
  if let Ok(size)=w.inner_size(){
   let scale=w.scale_factor().unwrap_or(1.0);
   let width=size.width as f64/scale;let height=size.height as f64/scale;
   if let Some(bar)=app.get_webview(&format!("{id}-bar")){let _=bar.set_bounds(Rect{position:Position::Logical(LogicalPosition::new(0.0,0.0)),size:Size::Logical(LogicalSize::new(width,BROWSER_BAR_H))});}
   if let Some(page)=app.get_webview(id){let _=page.set_bounds(Rect{position:Position::Logical(LogicalPosition::new(0.0,BROWSER_BAR_H)),size:Size::Logical(LogicalSize::new(width,(height-BROWSER_BAR_H).max(50.0)))});}
  }
 }
}
async fn cdp(w:WebviewWindow,method:String,params:Value)->Reply{cdp_webview(w.as_ref().clone(),method,params).await} async fn cdp_webview(w:tauri::Webview,method:String,params:Value)->Reply{
 let (tx,rx)=oneshot::channel(); let slot=Arc::new(Mutex::new(Some(tx)));
 let p=params.to_string(); let s=slot.clone();
 w.with_webview(move |wv|unsafe{
  use webview2_com::CallDevToolsProtocolMethodCompletedHandler;
  use windows_core::{HSTRING,PCWSTR};
  let core=match wv.controller().CoreWebView2(){Ok(c)=>c,Err(e)=>{if let Some(t)=s.lock().unwrap().take(){let _=t.send(Err(e.to_string()));}return;}};
  let m=HSTRING::from(method);let p=HSTRING::from(p);let sc=s.clone();
  let h=CallDevToolsProtocolMethodCompletedHandler::create(Box::new(move |code,result|{
   let r=if code.is_ok(){serde_json::from_str(&result).map_err(|e|e.to_string())}else{Err(format!("WebView2 CDP: {:?}",code))};
   if let Some(tx)=sc.lock().unwrap().take(){let _=tx.send(r);}Ok(())
  }));
  if let Err(e)=core.CallDevToolsProtocolMethod(PCWSTR(m.as_ptr()),PCWSTR(p.as_ptr()),&h){if let Some(tx)=s.lock().unwrap().take(){let _=tx.send(Err(e.to_string()));}}
 }).map_err(|e|e.to_string())?;
 tokio::time::timeout(Duration::from_secs(65),rx).await.map_err(|_|"Browser operation timed out".to_string())?.map_err(|_|"Browser callback closed".to_string())?
}
fn account_url(s:&str)->bool{tauri::Url::parse(s).map(|u|u.scheme()=="https"&&u.host_str().is_some()&&u.username().is_empty()&&u.password().is_none()).unwrap_or(false)}
async fn account_events(w:&WebviewWindow,b:Arc<Bridge>,id:String)->Result<(),String>{
 let(tx,rx)=oneshot::channel();
 w.with_webview(move|wv|unsafe{
  use webview2_com::{DevToolsProtocolEventReceivedEventHandler,take_pwstr,DownloadStartingEventHandler,BytesReceivedChangedEventHandler};
  use webview2_com::Microsoft::Web::WebView2::Win32::*;
  use windows_core::{HSTRING,PCWSTR,PWSTR,Interface};
  let result=(||->Result<(),String>{
   let core=wv.controller().CoreWebView2().map_err(|e|e.to_string())?;
   let name=HSTRING::from("Page.fileChooserOpened");
   let receiver=core.GetDevToolsProtocolEventReceiver(PCWSTR(name.as_ptr())).map_err(|e|e.to_string())?;
   let bridge=b.clone();let label=id.clone();
   let handler=DevToolsProtocolEventReceivedEventHandler::create(Box::new(move|_,args|{
    if let Some(a)=args{let mut json_text=PWSTR::null();a.ParameterObjectAsJson(&mut json_text)?;
     if let Ok(params)=serde_json::from_str::<Value>(&take_pwstr(json_text)){let _=bridge.send(json!({"type":"browser-event","id":label,"method":"Page.fileChooserOpened","params":params}));}
    }Ok(())
   }));
   receiver.add_DevToolsProtocolEventReceived(&handler,&mut 0i64).map_err(|e|e.to_string())?;
   let dlcore=core.cast::<ICoreWebView2_4>().map_err(|e|e.to_string())?;
   let dl_bridge=b.clone();let dl_id=id.clone();
   let dl=DownloadStartingEventHandler::create(Box::new(move|_,args|{
    if let Some(a)=args{
     let op=a.DownloadOperation()?;
     let mut uri=PWSTR::null();op.Uri(&mut uri)?;let uri=take_pwstr(uri);
     let rule={let map=dl_bridge.downloads.lock().unwrap();map.get(&dl_id).map(|d|(d.service.clone(),d.limit,d.token.clone()))};
     let Some((service,limit,token))=rule else{a.SetCancel(true)?;return Ok(())};
     if !tauri::Url::parse(&uri).ok().map(|u|allowed_download(&service,&u)).unwrap_or(false){a.SetCancel(true)?;return Ok(())}
     let mut size=0i64;op.TotalBytesToReceive(&mut size)?;if size>limit as i64{a.SetCancel(true)?;return Ok(())}
     let check_b=dl_bridge.clone();let check_id=dl_id.clone();let check_token=token.clone();
     let progress=BytesReceivedChangedEventHandler::create(Box::new(move|sender,_|{
      if let Some(op)=sender{let mut received=0;op.BytesReceived(&mut received)?;
       let active=check_b.downloads.lock().unwrap().get(&check_id).map(|d|d.token==check_token&&!d.cancelled).unwrap_or(false);
       if received>limit as i64||!active{let _=op.Cancel();}
      }Ok(())
     }));
     op.add_BytesReceivedChanged(&progress,&mut 0i64)?;
    }Ok(())
   }));
   dlcore.add_DownloadStarting(&dl,&mut 0i64).map_err(|e|e.to_string())?;
   Ok(())
  })();
  let _=tx.send(result);
 }).map_err(|e|e.to_string())?;
 tokio::time::timeout(Duration::from_secs(10),rx).await.map_err(|_|"Account event initialization timeout".to_string())?.map_err(|_|"Account callback disconnected".to_string())?
}

async fn set_guards(w:&WebviewWindow,origin:Option<String>)->Result<(),String>{set_webview_guards(w.as_ref(),origin).await} async fn set_webview_guards(w:&tauri::Webview,origin:Option<String>)->Result<(),String>{
 let(tx,rx)=oneshot::channel();
 w.with_webview(move |wv|unsafe{
   use webview2_com::{PermissionRequestedEventHandler,WebResourceRequestedEventHandler,take_pwstr};
   use webview2_com::Microsoft::Web::WebView2::Win32::*;
   use windows_core::{Interface,HSTRING,PCWSTR,PWSTR};
   let result=(||->Result<(),String>{
    let core=wv.controller().CoreWebView2().map_err(|e|e.to_string())?;
    let perm=PermissionRequestedEventHandler::create(Box::new(move|_,args|{if let Some(a)=args{a.SetState(COREWEBVIEW2_PERMISSION_STATE_DENY)?;}Ok(())}));
    core.add_PermissionRequested(&perm,&mut 0i64).map_err(|e|e.to_string())?;
    if let Some(origin)=origin{
     let extended=core.cast::<ICoreWebView2_22>().map_err(|e|format!("WebView2 too old for isolated preview: {e}"))?;
     let filter=HSTRING::from("*");
     extended.AddWebResourceRequestedFilterWithRequestSourceKinds(PCWSTR(filter.as_ptr()),COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL,COREWEBVIEW2_WEB_RESOURCE_REQUEST_SOURCE_KINDS_ALL).map_err(|e|e.to_string())?;
     let env=core.cast::<ICoreWebView2_2>().map_err(|e|e.to_string())?.Environment().map_err(|e|e.to_string())?;
     let handler=WebResourceRequestedEventHandler::create(Box::new(move|_,args|{
      if let Some(a)=args {
       let request=a.Request()?;let mut uri=PWSTR::null();request.Uri(&mut uri)?;let uri=take_pwstr(uri);
       let valid=tauri::Url::parse(&uri).map(|u|u.origin().ascii_serialization()==origin||matches!(u.scheme(),"data"|"blob")&&u.origin().ascii_serialization()==origin).unwrap_or(false);
       if !valid{
        let reason=HSTRING::from("Blocked");let headers=HSTRING::from("Content-Type: text/plain\r\nCache-Control: no-store");
        let response=env.CreateWebResourceResponse(None::<&windows::Win32::System::Com::IStream>,403,PCWSTR(reason.as_ptr()),PCWSTR(headers.as_ptr()))?;
        a.SetResponse(&response)?;
       }
      }Ok(())
     }));
     core.add_WebResourceRequested(&handler,&mut 0i64).map_err(|e|e.to_string())?;
    }
    Ok(())
   })();
   let _=tx.send(result);
 }).map_err(|e|e.to_string())?;
 tokio::time::timeout(Duration::from_secs(10),rx).await.map_err(|_|"Webview security guard timeout".to_owned())?.map_err(|_|"Webview guard disconnected".to_owned())?
}
async fn preview(app:AppHandle,b:Arc<Bridge>,p:Value)->Reply{
 let url=tauri::Url::parse(text(&p,"url")?).map_err(|e|e.to_string())?;
 if !matches!(url.scheme(),"http"|"https")||!matches!(url.host_str(),Some("localhost"|"127.0.0.1"|"[::1]"))||!url.username().is_empty()||url.password().is_some(){return Err("Only local project preview is accepted".into())}
 let origin=url.origin().ascii_serialization();
 let nav_origin=origin.clone();
 let id=format!("agent-preview-{}",b.seq.fetch_add(1,std::sync::atomic::Ordering::Relaxed));
 let dir=b.root.join("preview").join(&id);std::fs::create_dir_all(&dir).map_err(|e|e.to_string())?;
 let width=num(&p,"width",1280).clamp(320,1920);let height=num(&p,"height",900).clamp(240,1200);
 let w=WebviewWindowBuilder::new(&app,&id,WebviewUrl::External(tauri::Url::parse("about:blank").unwrap()))
  .title("SYNERA QA preview").visible(false).skip_taskbar(true).inner_size(width as f64,height as f64).data_directory(dir.clone())
  .on_navigation(move|u|u.as_str()=="about:blank"||u.origin().ascii_serialization()==nav_origin)
  .on_new_window(|_,_|tauri::webview::NewWindowResponse::Deny)
  .on_download(|_,_|false).build().map_err(|e|e.to_string())?;
 let result=async{
  set_guards(&w,Some(origin.clone())).await?;
  w.navigate(url.clone()).map_err(|e|e.to_string())?;
  for _ in 0..40{
   if let Ok(v)=cdp(w.clone(),"Runtime.evaluate".into(),json!({"expression":"({href:location.href,ready:document.readyState})","returnByValue":true})).await{
    let val=&v["result"]["value"];if val["ready"]=="complete"&&tauri::Url::parse(val["href"].as_str().unwrap_or("")).ok().map(|u|u.origin().ascii_serialization()==origin).unwrap_or(false){break;}
   }
   tokio::time::sleep(Duration::from_millis(400)).await;
  }
  let current=w.url().map_err(|e|e.to_string())?;if current.origin().ascii_serialization()!=origin{return Err("Preview did not reach expected origin".into())}
  tokio::time::sleep(Duration::from_millis(800)).await;
  cdp(w.clone(),"Page.captureScreenshot".into(),json!({"format":"png","fromSurface":true})).await
 }.await;
 let _=w.destroy();let _=std::fs::remove_dir_all(&dir);
 result
}

async fn native(app:AppHandle,b:Arc<Bridge>,method:&str,p:Value)->Reply{
 if method.starts_with("dm-"){return dm::native_dm(app,b,method,p).await;} match method{
 "preview"=>preview(app,b,p).await,
 "create"=>{
  let id=text(&p,"id")?.to_owned();let profile=text(&p,"profile")?;
  if !valid_label(&id)||!valid_profile(profile){return Err("Invalid profile".into())}
  let url=text(&p,"url")?; if !account_url(url){return Err("Only HTTPS service pages allowed".into())}
  let dir=b.root.join("profiles").join(profile);std::fs::create_dir_all(&dir).map_err(|e|e.to_string())?;
  let u=tauri::Url::parse(url).map_err(|e|e.to_string())?;
  let download_bridge=b.clone();let download_id=id.clone();
  let auth_popup=p["authPopup"].as_bool().unwrap_or(false);let popup_app=app.clone();let popup_dir=dir.clone();let parent_id=id.clone();let popup_seq=Arc::new(std::sync::atomic::AtomicU64::new(0));
  let w=WebviewWindowBuilder::new(&app,&id,WebviewUrl::External(tauri::Url::parse("about:blank").unwrap()))
   .on_download(move |_view,event|{
    use tauri::webview::DownloadEvent;
    let mut map=download_bridge.downloads.lock().unwrap();
    match event {
     DownloadEvent::Requested{url,destination}=>{
      let Some(d)=map.get_mut(&download_id) else{return false};
      if d.claimed||d.cancelled||!allowed_download(&d.service,&url)||(!d.expected.is_empty()&&url.as_str()!=d.expected){return false}
      d.claimed=true;*destination=d.path.clone();true
     }
     DownloadEvent::Finished{url,path,success}=>{
      if let Some(d)=map.remove(&download_id){
       let len=std::fs::metadata(&d.path).map(|m|m.len()).unwrap_or(0);
       let ok=success&&d.claimed&&!d.cancelled&&allowed_download(&d.service,&url)&&path.as_ref().map(|p|p==&d.path).unwrap_or(false)&&len>0&&len<=d.limit;
       if !ok{let _=std::fs::remove_file(&d.path);}
       let _=download_bridge.send(json!({"type":"download-event","token":d.token,"ok":ok,"size":len}));
      }true
     }
     _=>false
    }
   })
   .title(p["title"].as_str().unwrap_or("SYNERA account")).inner_size(num(&p,"width",1280) as f64,num(&p,"height",900) as f64)
   .visible(p["visible"].as_bool().unwrap_or(false)).skip_taskbar(!p["visible"].as_bool().unwrap_or(false))
   .data_directory(dir).on_navigation(|u|u.scheme()=="https"||u.as_str()=="about:blank")
   .on_new_window(move |url,features|{
      use tauri::webview::NewWindowResponse;
      if !auth_popup{return NewWindowResponse::Allow}
      let allowed=|u:&tauri::Url| u.as_str()=="about:blank" || (u.scheme()=="https"&&u.port().is_none()&&u.username().is_empty()&&u.password().is_none()&&u.host_str().map(|h|h=="claude.ai"||h.ends_with(".claude.ai")||h=="anthropic.com"||h.ends_with(".anthropic.com")||h=="google.com"||h.ends_with(".google.com")||h=="appleid.apple.com").unwrap_or(false));
      if !allowed(&url)||!popup_app.get_webview_window(&parent_id).and_then(|w|w.is_visible().ok()).unwrap_or(false){return NewWindowResponse::Deny}
      let n=popup_seq.fetch_add(1,std::sync::atomic::Ordering::Relaxed);
      let label=format!("oauth-{}-{}",parent_id,n);
      match WebviewWindowBuilder::new(&popup_app,label,WebviewUrl::External("about:blank".parse().unwrap()))
        .window_features(features).title("Login Claude").inner_size(520.0,740.0).data_directory(popup_dir.clone())
        .on_navigation(allowed).on_new_window(|_,_|NewWindowResponse::Deny)
        .on_download(|_,_|false).build(){
        Ok(window)=>NewWindowResponse::Create{window},
        Err(_)=>NewWindowResponse::Deny
      }
   })
   .build().map_err(|e|e.to_string())?;
  if let Err(e)=set_guards(&w,None).await{let _=w.destroy();return Err(e)} if let Err(e)=account_events(&w,b.clone(),id.clone()).await{let _=w.destroy();return Err(e)} w.navigate(u).map_err(|e|e.to_string())?;let ww=w.clone();let bid=id.clone();let close_id=id.clone();let close_bridge=b.clone();
  w.on_window_event(move |event|if let WindowEvent::CloseRequested{api,..}=event{api.prevent_close();let _=ww.hide();let _=ww.set_skip_taskbar(true);let _=close_bridge.send(json!({"type":"window-hidden","id":close_id}));});
  Ok(json!({"id":bid}))
 }
 "download-arm"=>{
  let id=text(&p,"id")?;let _=win(&app,&p)?;
  let service=text(&p,"service")?.to_owned();let token=text(&p,"token")?.to_owned();
  let limit=num(&p,"limit",0).min(50*1024*1024);
  let path=PathBuf::from(text(&p,"path")?);let parent=path.parent().ok_or("Invalid destination")?;
  let parent=parent.canonicalize().map_err(|e|e.to_string())?;
  let attachment_root=b.root.join("attachments").canonicalize().map_err(|e|e.to_string())?;
  if limit==0||!parent.starts_with(attachment_root)||path.exists(){return Err("Invalid download destination".into())}
  let mut map=b.downloads.lock().unwrap();if map.contains_key(id){return Err("Download already active".into())}
  map.insert(id.to_owned(),Download{service,expected:p["expected"].as_str().unwrap_or("").to_owned(),token,path,limit,claimed:false,cancelled:false});Ok(json!(true))
 }
 "download-disarm"=>{
 let id=text(&p,"id")?;let mut map=b.downloads.lock().unwrap();if let Some(d)=map.get_mut(id){if d.token==p["token"].as_str().unwrap_or(""){if d.claimed{d.cancelled=true;}else{map.remove(id);}}}
 Ok(json!(true))
 }
 "browser-create"=>{
  // Browser SYNERA: jendela terlihat pemilik, profil sendiri (bukan sesi
  // layanan AI anggota). Bilah alamat adalah webview baris tetap di atas
  // webview halaman, jadi halaman utuh tidak tertutup bilah.
  let id=text(&p,"id")?.to_owned();
  if !id.starts_with("agent-synera-browser-")||!valid_label(&id){return Err("Invalid SYNERA browser window".into())}
  if browser_window(&app,&id).is_some(){return Ok(json!({"id":id}))}
  let url=text(&p,"url")?;
  let parsed=tauri::Url::parse(url).map_err(|e|e.to_string())?;
  if !(url=="about:blank"||(matches!(parsed.scheme(),"http"|"https")&&parsed.host_str().is_some()&&parsed.username().is_empty()&&parsed.password().is_none())){return Err("Browser SYNERA hanya membuka http/https tanpa kredensial di URL".into())}
  let dir=b.root.join("synera-browser").join(&id);std::fs::create_dir_all(&dir).map_err(|e|e.to_string())?;
  let window=WindowBuilder::new(&app,format!("{id}-win"))
   .title(p["title"].as_str().unwrap_or("Browser SYNERA")).inner_size(1180.0,820.0)
   .visible(true).skip_taskbar(false)
   .build().map_err(|e|e.to_string())?;
  let bar_app=app.clone();let bar_page=id.clone();let bar_bridge=b.clone();let bar_id=id.clone();
  let bar=window.add_child(
   WebviewBuilder::new(format!("{id}-bar"),WebviewUrl::App("browser-bar.html".into()))
    .on_navigation(move|u|{
     if u.scheme()=="synera-bar"{
      if let Some(page)=bar_app.get_webview(&bar_page){
       if u.path()=="handback"{let _=bar_bridge.send(json!({"type":"browser-handback","id":bar_id}));return false;}
       let js=match u.path(){"back"=>"history.back()","forward"=>"history.forward()","reload"=>"location.reload()",_=>""};
       if !js.is_empty(){let _=page.eval(js);}
      }
      return false;
     }
     true
    }),
   LogicalPosition::new(0.0,0.0),LogicalSize::new(1180.0,BROWSER_BAR_H)).map_err(|e|e.to_string())?;
  let _=bar;
  let page=window.add_child(
   WebviewBuilder::new(&id,WebviewUrl::External(tauri::Url::parse("about:blank").unwrap()))
    .data_directory(dir)
    .on_navigation(|u|matches!(u.scheme(),"http"|"https")||u.as_str()=="about:blank")
    .on_new_window(|_,_|tauri::webview::NewWindowResponse::Deny)
    .on_download(|_,_|false),
   LogicalPosition::new(0.0,BROWSER_BAR_H),LogicalSize::new(1180.0,820.0-BROWSER_BAR_H)).map_err(|e|e.to_string())?;
  if let Err(e)=set_webview_guards(&page,None).await{let _=window.destroy();return Err(e)}
  layout_browser(&app,&id);
  if url!="about:blank"{page.navigate(parsed).map_err(|e|e.to_string())?;}
  let ww=window.clone();let resize_app=app.clone();let resize_id=id.clone();let close_id=id.clone();let close_bridge=b.clone();
  window.on_window_event(move |event|match event{
   WindowEvent::CloseRequested{api,..}=>{api.prevent_close();let _=ww.hide();let _=ww.set_skip_taskbar(true);let _=close_bridge.send(json!({"type":"window-hidden","id":close_id}));}
   WindowEvent::Resized(_)=>layout_browser(&resize_app,&resize_id),
   _=>{}
  });
  Ok(json!({"id":id}))
 }
 "browser-bar"=>{
  let id=text(&p,"id")?;if !id.starts_with("agent-synera-browser-")||!valid_label(id){return Err("Invalid SYNERA browser window".into())}
  let label=serde_json::to_string(text(&p,"text")?).unwrap_or_else(|_|"\"\"".into());
  if let Some(bar)=app.get_webview(&format!("{id}-bar")){let _=bar.eval(format!("document.getElementById('addr').textContent={label}"));}
  Ok(json!(true))
 }
 "browser-navigate"=>{let u=text(&p,"url")?;let parsed=tauri::Url::parse(u).map_err(|e|e.to_string())?;if !(matches!(parsed.scheme(),"http"|"https")&&parsed.host_str().is_some()&&parsed.username().is_empty()&&parsed.password().is_none()){return Err("Browser SYNERA hanya membuka http/https tanpa kredensial di URL".into())}let id=text(&p,"id")?.to_owned();if let Some(w)=browser_window(&app,&id){let _=w.set_skip_taskbar(false);let _=w.show();layout_browser(&app,&id);let page=app.get_webview(&id).ok_or("Browser window closed")?;page.navigate(parsed).map_err(|e|e.to_string())?;}else{let w=win(&app,&p)?;w.set_skip_taskbar(false).map_err(|e|e.to_string())?;w.show().map_err(|e|e.to_string())?;w.navigate(parsed).map_err(|e|e.to_string())?;}Ok(json!(true))}
 "navigate"=>{let u=text(&p,"url")?;if !account_url(u){return Err("Invalid navigation URL".into())}win(&app,&p)?.navigate(tauri::Url::parse(u).map_err(|e|e.to_string())?).map_err(|e|e.to_string())?;Ok(json!(true))}
 "cdp"=>{let id=text(&p,"id")?.to_owned();if !valid_label(&id){return Err("Invalid account window".into())}match app.get_webview_window(&id){Some(w)=>cdp(w,text(&p,"method")?.to_owned(),p["params"].clone()).await,None=>{let page=app.get_webview(&id).ok_or("Browser window closed")?;cdp_webview(page,text(&p,"method")?.to_owned(),p["params"].clone()).await}}}
 "url"=>{let id=text(&p,"id")?.to_owned();if !valid_label(&id){return Err("Invalid account window".into())}match app.get_webview_window(&id){Some(w)=>Ok(json!(w.url().map_err(|e|e.to_string())?.as_str())),None=>{let page=app.get_webview(&id).ok_or("Browser window closed")?;Ok(json!(page.url().map_err(|e|e.to_string())?.as_str()))}}}
 "focus-main"=>{if let Some(w)=app.get_webview_window("main"){let _=w.set_focus();}Ok(json!(true))}
 "title"=>{let title=text(&p,"title")?;if title.len()>150{return Err("Invalid title".into())}let id=text(&p,"id")?.to_owned();if let Some(w)=browser_window(&app,&id){w.set_title(title).map_err(|e|e.to_string())?;}else{win(&app,&p)?.set_title(title).map_err(|e|e.to_string())?;}Ok(json!(true))}
 "show"=>{let id=text(&p,"id")?.to_owned();if let Some(w)=browser_window(&app,&id){let _=w.set_skip_taskbar(false);w.show().map_err(|e|e.to_string())?;let _=w.set_focus();layout_browser(&app,&id);}else{let w=win(&app,&p)?;w.set_skip_taskbar(false).map_err(|e|e.to_string())?;w.show().map_err(|e|e.to_string())?;w.set_focus().map_err(|e|e.to_string())?;}Ok(json!(true))}
 "hide"=>{let id=text(&p,"id")?.to_owned();if let Some(w)=browser_window(&app,&id){w.hide().map_err(|e|e.to_string())?;let _=w.set_skip_taskbar(true);}else{let w=win(&app,&p)?;w.hide().map_err(|e|e.to_string())?;let _=w.set_skip_taskbar(true);}Ok(json!(true))}
 "destroy"=>{let id=text(&p,"id")?.to_owned();if let Some(w)=browser_window(&app,&id){w.destroy().map_err(|e|e.to_string())?;}else if let Ok(w)=win(&app,&p){w.destroy().map_err(|e|e.to_string())?;}Ok(json!(true))}
 "delete-profile"=>{
  let profile=text(&p,"profile")?;
  if !valid_profile(profile)||!profile.starts_with("member-"){return Err("Invalid member profile".into())}
  // Owner-confirmed member removal: close login popups that may hold the
  // profile, then delete only this member's WebView2 profile directory.
  for (label,w) in app.webview_windows(){if label.starts_with("oauth-"){let _=w.destroy();}}
  let dir=b.root.join("profiles").join(profile);
  let mut last_err=None;
  for _ in 0..12{
   match std::fs::remove_dir_all(&dir){Ok(())=>{last_err=None;break;}Err(e) if e.kind()==std::io::ErrorKind::NotFound=>{last_err=None;break;}Err(e)=>{last_err=Some(e);tokio::time::sleep(Duration::from_millis(250)).await;}}
  }
  if let Some(e)=last_err{return Err(format!("Profil anggota belum bisa dibersihkan: {e}"));}
  Ok(json!(true))
 }
 "dialog"=>{let d=app.dialog().file().set_title(p["title"].as_str().unwrap_or("SYNERA"));
 let kind=p["kind"].as_str().unwrap_or("file");
 let paths=match kind{
 "folder"=>d.blocking_pick_folder().into_iter().collect::<Vec<_>>(),
 "save"=>{let d=if let Some(name)=p["name"].as_str(){d.set_file_name(name)}else{d};d.blocking_save_file().into_iter().collect()},
 "multi"=>d.blocking_pick_files().unwrap_or_default(),
 _=>d.blocking_pick_file().into_iter().collect()
 };let paths:Vec<String>=paths.into_iter().filter_map(|p|p.into_path().ok()).map(|p|p.to_string_lossy().to_string()).collect();Ok(json!(paths))}
 "photo"=>{let path=text(&p,"path")?;let meta=std::fs::metadata(path).map_err(|e|e.to_string())?;if meta.len()>10*1024*1024{return Err("Foto maksimal 10 MB".into())}
 let i=image::ImageReader::open(path).map_err(|e|e.to_string())?.with_guessed_format().map_err(|e|e.to_string())?.decode().map_err(|e|e.to_string())?;
 let side=i.width().min(i.height());if side==0{return Err("Foto kosong".into())}
 let cropped=i.crop_imm((i.width()-side)/2,(i.height()-side)/2,side,side).resize_exact(192,192,image::imageops::FilterType::Lanczos3);
 let mut buf=Vec::new();image::codecs::jpeg::JpegEncoder::new_with_quality(&mut buf,85).encode_image(&cropped).map_err(|e|e.to_string())?;Ok(json!(format!("data:image/jpeg;base64,{}",STANDARD.encode(buf))))}
 "external"=>{let u=text(&p,"url")?;if !account_url(u){return Err("Only HTTPS URLs allowed".into())}Command::new("rundll32.exe").arg("url.dll,FileProtocolHandler").arg(u).spawn().map_err(|e|e.to_string())?;Ok(json!(true))}
 _=>Err("Unknown native operation".into())
 }
}
#[tauri::command]
async fn engine(window:tauri::Webview,app:AppHandle,channel:String,args:Vec<Value>)->Reply{
 if window.label()!="main" {return Err("Access denied".into())}
 let url=window.url().map_err(|e|e.to_string())?;
 if !(url.scheme()=="tauri"|| (url.scheme()=="http"&&url.host_str()==Some("tauri.localhost"))){return Err("Untrusted frontend".into());}
 let b=app.state::<Arc<Bridge>>().inner().clone();
 let id=b.seq.fetch_add(1,std::sync::atomic::Ordering::Relaxed).to_string();
 let(tx,rx)=oneshot::channel();b.pending.lock().unwrap().insert(id.clone(),tx);
 if let Err(e)=b.send(json!({"type":"invoke","id":id,"channel":channel,"args":args})){b.pending.lock().unwrap().remove(&id);return Err(e);}
 let r=tokio::time::timeout(Duration::from_secs(1800),rx).await;
 b.pending.lock().unwrap().remove(&id);
 r.map_err(|_|"Engine timeout".to_string())?.map_err(|_|"Engine disconnected".to_string())?
}
fn normal_path(p:PathBuf)->PathBuf{
 let s=p.to_string_lossy();
 if let Some(v)=s.strip_prefix(r"\\?\UNC\") {return PathBuf::from(format!(r"\\{}",v))}
 if let Some(v)=s.strip_prefix(r"\\?\") {return PathBuf::from(v)}
 p
}
fn start(app:&AppHandle)->Result<(),String>{
 let root=normal_path(app.path().app_local_data_dir().map_err(|e|e.to_string())?);std::fs::create_dir_all(&root).map_err(|e|e.to_string())?;
 std::fs::write(root.join("startup.log"),"Tauri setup entered\n").map_err(|e|e.to_string())?;
 let runtime=normal_path(app.path().resource_dir().map_err(|e|e.to_string())?).join("runtime");
 let runtime=if runtime.join("engine.js").exists(){runtime}else{Path::new(env!("CARGO_MANIFEST_DIR")).join("runtime")};
 let mut c=Command::new(runtime.join("node.exe"));c.arg("engine.js").current_dir(&runtime).env("SYNERA_DATA",&root).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(std::fs::File::create(root.join("engine-errors.log")).map_err(|e|e.to_string())?);
 #[cfg(windows)] {use std::os::windows::process::CommandExt;c.creation_flags(0x08000000);}
 let mut child=c.spawn().map_err(|e|format!("Engine unavailable: {e}"))?;
 let _=std::fs::write(root.join("startup.log"),format!("Tauri setup entered; node PID {}; runtime {}\n",child.id(),runtime.display()));let input=child.stdin.take().ok_or("Engine stdin")?;let out=child.stdout.take().ok_or("Engine stdout")?;
 let b=Arc::new(Bridge{downloads:Mutex::new(HashMap::new()),input:Mutex::new(input),child:Mutex::new(child),pending:Mutex::new(HashMap::new()),seq:std::sync::atomic::AtomicU64::new(1),root});app.manage(b.clone());app.manage(dm::DmState::default());
 let a=app.clone();std::thread::spawn(move||{
  for line in BufReader::new(out).lines().map_while(Result::ok){
   if line.len()>100_000_000 {continue}
   let Ok(v)=serde_json::from_str::<Value>(&line) else{continue};
   match v["type"].as_str(){
    Some("reply")=>{if let Some(tx)=b.pending.lock().unwrap().remove(v["id"].as_str().unwrap_or("")){let _=tx.send(if v["ok"]==true{Ok(v["value"].clone())}else{Err(v["error"].as_str().unwrap_or("Engine error").into())});}}
    Some("event")=>{if let Some(w)=a.get_webview_window("main"){if let Some(name)=v["event"].as_str(){let _=w.emit(name,v["data"].clone());}}}
    Some("native")=>{let a=a.clone();let b=b.clone();tauri::async_runtime::spawn(async move{let r=native(a,b.clone(),v["method"].as_str().unwrap_or(""),v["params"].clone()).await;let _=b.send(match r{Ok(value)=>json!({"type":"native-reply","id":v["id"],"ok":true,"value":value}),Err(error)=>json!({"type":"native-reply","id":v["id"],"ok":false,"error":error})});});}
    _=>{}
   }
  }
  for (_,tx) in b.pending.lock().unwrap().drain(){let _=tx.send(Err("Local engine stopped".into()));}
 });Ok(())
}
fn main(){
 let app=tauri::Builder::default().on_window_event(|window,event|{if window.label()=="main"{if let WindowEvent::CloseRequested{api,..}=event{api.prevent_close();window.app_handle().exit(0);}}}).plugin(tauri_plugin_dialog::init()).invoke_handler(tauri::generate_handler![engine]).setup(|app|{start(app.handle()).map_err(std::io::Error::other)?;Ok(())}).build(tauri::generate_context!()).expect("Failed to start SYNERA");
 app.run(|app,event|if let tauri::RunEvent::Exit=event{if let Some(b)=app.try_state::<Arc<Bridge>>(){let _=b.send(json!({"type":"shutdown"}));std::thread::sleep(Duration::from_millis(500));let _=b.child.lock().unwrap().kill();}});
}
