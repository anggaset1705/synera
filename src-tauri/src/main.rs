#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use std::{collections::HashMap, io::{BufRead, BufReader, Write}, path::{Path,PathBuf}, process::{Child,ChildStdin,ChildStdout,Command,Stdio}, sync::{Arc,Mutex}, time::Duration};
use serde_json::{json,Value};
use tauri::{AppHandle,Emitter,LogicalPosition,LogicalSize,Manager,Position,Rect,Size,WebviewBuilder,WebviewWindow,WebviewWindowBuilder,WebviewUrl,WindowBuilder,WindowEvent};
use tokio::sync::oneshot;
use base64::{Engine,engine::general_purpose::STANDARD};
use tauri_plugin_dialog::DialogExt;

mod dm; mod single; mod splash; type Reply = Result<Value,String>;
struct Download { service:String, expected:String, token:String, path:PathBuf, limit:u64, claimed:bool, cancelled:bool, opaque_image:bool }
fn allowed_download(service:&str,url:&tauri::Url)->bool {
 let suffixes:&[&str]=match service{
 "chatgpt"=>&["chatgpt.com","openai.com","oaiusercontent.com","blob.core.windows.net"],
 "gemini"=>&["gemini.google.com","googleusercontent.com","gstatic.com","googleapis.com"],
 "claude"=>&["claude.ai","anthropic.com","claudeusercontent.com"],
 "muse"=>&["muse.ai","muse.com","museai.com"], _=>return false};
 if url.scheme()=="blob"{return tauri::Url::parse(url.path()).ok().map(|u|allowed_download(service,&u)).unwrap_or(false)}
 url.scheme()=="https"&&url.username().is_empty()&&url.password().is_none()&&url.port().is_none()&&url.host_str().map(|h|suffixes.iter().any(|s|h==*s||h.ends_with(&format!(".{s}")))).unwrap_or(false)
}
// The Gemini inline download action can create a sandbox-origin blob.
 // Only an explicitly armed image action in the verified Gemini page may
 // accept a single well-formed opaque blob. Other providers remain unchanged.
fn opaque_blob_image(url:&tauri::Url)->bool{
 if url.scheme()!="blob"||url.query().is_some()||url.fragment().is_some(){return false}
 let Some(id)=url.path().strip_prefix("null/") else{return false};
 id.len()==36&&id.bytes().enumerate().all(|(i,c)|if [8,13,18,23].contains(&i){c==b'-'}else{c.is_ascii_hexdigit()})
}
fn allowed_armed_download(d:&Download,url:&tauri::Url)->bool{
 allowed_download(&d.service,url)||(d.opaque_image&&d.service=="gemini"&&opaque_blob_image(url))
}
// Compare existing files by their canonical Windows path, not separator/casing
// differences in the WebView2 result. Never accept an absent path or symlink.
fn opaque_image_signature(path:&Path)->bool{
 let Ok(mut f)=std::fs::File::open(path) else{return false};
 let mut b=[0u8;32];
 let Ok(n)=std::io::Read::read(&mut f,&mut b) else{return false};
 let b=&b[..n];
 b.starts_with(b"\x89PNG\r\n\x1a\n")&&b.get(12..16)==Some(b"IHDR")||
 b.starts_with(b"\xff\xd8\xff")||
 b.starts_with(b"RIFF")&&b.get(8..12)==Some(b"WEBP")||
 b.starts_with(b"GIF87a")||b.starts_with(b"GIF89a")||b.starts_with(b"BM")||
 b.get(4..8)==Some(b"ftyp")&&(b.get(8..12)==Some(b"avif")||b.get(8..12)==Some(b"avis"))
}
fn same_download_path(actual:Option<&PathBuf>,expected:&PathBuf)->bool{
 let Some(actual)=actual else{return false};
 let Ok(a)=actual.canonicalize() else{return false};
 let Ok(e)=expected.canonicalize() else{return false};
 a==e && std::fs::symlink_metadata(expected).map(|m|m.is_file()&&!m.file_type().is_symlink()).unwrap_or(false)
}
fn log_download_gate(root:&PathBuf,service:&str,stage:&str,url:&tauri::Url,detail:&str){
 if std::env::var("SYNERA_DOWNLOAD_QA").ok().as_deref()!=Some("1"){return}
 use std::io::Write;
 if let Ok(mut f)=std::fs::OpenOptions::new().create(true).append(true).open(root.join("download-gate.log")){
  let embedded=if url.scheme()=="blob"{tauri::Url::parse(url.path()).ok().map(|u|u.origin().ascii_serialization()).unwrap_or_else(||if url.path().starts_with("null/"){"opaque-null".into()}else{"unparseable".into()})}else{"none".into()};
  let _=writeln!(f,"{service} {stage} scheme={} host={} blob_origin={embedded} {detail}",url.scheme(),url.host_str().unwrap_or("(none)"));
 }
}
struct Bridge { downloads: Mutex<HashMap<String,Download>>, input: Mutex<ChildStdin>, child: Mutex<Child>, pending: Mutex<HashMap<String,oneshot::Sender<Reply>>>, seq: std::sync::atomic::AtomicU64, closing: std::sync::atomic::AtomicBool, root: PathBuf }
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
   let bar_height=if id.starts_with("agent-synera-browser-"){BROWSER_BAR_H}else{0.0};
   if let Some(bar)=app.get_webview(&format!("{id}-bar")){let _=bar.set_bounds(Rect{position:Position::Logical(LogicalPosition::new(0.0,0.0)),size:Size::Logical(LogicalSize::new(width,BROWSER_BAR_H))});}
   if let Some(page)=app.get_webview(id){if page.window().label()=="main"{return;}let _=page.set_bounds(Rect{position:Position::Logical(LogicalPosition::new(0.0,bar_height)),size:Size::Logical(LogicalSize::new(width,(height-bar_height).max(50.0)))});}
  }
 }
}

fn undock_browser(app:&AppHandle,id:&str)->Result<(),String>{
 if let Some(page)=app.get_webview(id){
  if page.window().label()=="main"{
   page.hide().map_err(|e|e.to_string())?;
   let home=browser_window(app,id).ok_or("Original browser window unavailable")?;
   page.reparent(&home).map_err(|e|e.to_string())?;
   layout_browser(app,id);
   page.show().map_err(|e|e.to_string())?;
  }
 }
 Ok(())
}
fn park_browser(app:&AppHandle,id:&str)->Reply{
 if !id.starts_with("agent-synera-browser-")||!valid_label(id){return Err("Invalid browser panel".into())}
 let page=app.get_webview(id).ok_or("Browser session is unavailable")?;
 // Keep the child attached to its current parent. A hidden controller may stop
 // producing frames. Park a docked child fully outside the parent client area,
 // so it is clipped and cannot overlap the main UI, but remains renderable.
 if page.window().label()=="main"{
  page.set_bounds(Rect{position:Position::Physical(tauri::PhysicalPosition::new(-1216,0)),size:Size::Physical(tauri::PhysicalSize::new(1180,760))}).map_err(|e|e.to_string())?;
  page.show().map_err(|e|e.to_string())?;
  if let Some(main)=app.get_window("main"){let _=main.set_focus();}
 }else{
  if let Some(home)=browser_window(app,id){let _=home.hide();}
 }
 Ok(json!(true))
}
fn dock_browser(app:&AppHandle,id:&str,rect:&Value)->Reply{
 if !id.starts_with("agent-synera-browser-")||!valid_label(id){return Err("Invalid browser panel".into())}
 if rect.is_null(){return park_browser(app,id)}
 dock_view(app,id,rect)
}
fn dock_provider(app:&AppHandle,id:&str,rect:&Value)->Reply{
 if !valid_label(id)||id.starts_with("agent-synera-browser-")||browser_window(app,id).is_none(){return Err("Invalid provider panel".into())}
 if rect.is_null(){undock_browser(app,id)?;if let Some(home)=browser_window(app,id){home.hide().map_err(|e|e.to_string())?;}return Ok(json!(true))}
 let result=dock_view(app,id,rect);if result.is_err(){let _=undock_browser(app,id);if let Some(home)=browser_window(app,id){let _=home.hide();}}result
}
fn dock_view(app:&AppHandle,id:&str,rect:&Value)->Reply{
 let page=app.get_webview(id).ok_or("Browser session is unavailable")?;
 let main=app.get_window("main").ok_or("Main window unavailable")?;
 let size=main.inner_size().map_err(|e|e.to_string())?;
 let n=|k:&str|rect[k].as_u64().ok_or_else(||format!("Invalid browser bounds: {k}"));
 let x=n("x")?;let y=n("y")?;let w=n("width")?;let h=n("height")?;
 if x>=size.width as u64||y>=size.height as u64||w<120||h<100{return Err("Browser panel too small".into())}
 let w=w.min(size.width as u64-x);let h=h.min(size.height as u64-y);
 if w<120||h<100{return Err("Browser panel too small".into())}
 if page.window().label()!="main"{
  let home=browser_window(app,id).ok_or("Original browser window unavailable")?;
  let _=home.hide();let _=home.set_skip_taskbar(true);
  page.hide().map_err(|e|e.to_string())?;
  if let Err(err)=page.reparent(&main){let _=page.reparent(&home);let _=page.show();return Err(err.to_string())}
 }
 // Apply complete physical bounds atomically. Wry 0.57 child reparent retains
 // the old parent in bounds(), so separate set_size/set_position can offset it.
 page.set_bounds(Rect{position:Position::Physical(tauri::PhysicalPosition::new(x as i32,y as i32)),size:Size::Physical(tauri::PhysicalSize::new(w as u32,h as u32))}).map_err(|e|e.to_string())?;
 page.show().map_err(|e|e.to_string())?;
 Ok(json!(true))
}

async fn browser_qa_bounds(app:&AppHandle,id:&str)->Reply{
 if !((std::env::var("SYNERA_BROWSER_QA").ok().as_deref()==Some("1")&&id.starts_with("agent-synera-browser-qa-"))||(std::env::var("SYNERA_ORIGINAL_QA").ok().as_deref()==Some("1")&&id.starts_with("agent-provider-qa-"))){return Err("QA only".into())}
 let page=app.get_webview(id).ok_or("QA page missing")?;
 let main=app.get_window("main").ok_or("Main missing")?;
 let main_hwnd=main.hwnd().map_err(|e|e.to_string())?;
 let raw=main_hwnd.0 as isize;
 let (tx,rx)=oneshot::channel();
 page.with_webview(move|wv|unsafe{
  use windows::Win32::Foundation::{HWND,RECT,POINT};
  #[link(name="user32")] extern "system" {fn GetWindowRect(h:isize,r:*mut RECT)->i32;fn ClientToScreen(h:isize,p:*mut POINT)->i32;}
  let result=(||->Reply{
   let ctl=wv.controller();let mut child=HWND::default();ctl.ParentWindow(&mut child).map_err(|e|e.to_string())?;
   let mut r=RECT::default();let mut p=POINT::default();let mut bounds=RECT::default();
   if GetWindowRect(child.0 as isize,&mut r)==0||ClientToScreen(raw,&mut p)==0{return Err("Native geometry unavailable".into())}
   ctl.Bounds(&mut bounds).map_err(|e|e.to_string())?;
   Ok(json!({"x":r.left-p.x,"y":r.top-p.y,"width":r.right-r.left,"height":r.bottom-r.top,"controllerWidth":bounds.right-bounds.left,"controllerHeight":bounds.bottom-bounds.top}))
  })();let _=tx.send(result);
 }).map_err(|e|e.to_string())?;
 tokio::time::timeout(Duration::from_secs(5),rx).await.map_err(|_|"QA geometry timeout".to_owned())?.map_err(|e|e.to_string())?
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
async fn account_events(w:&tauri::Webview,b:Arc<Bridge>,id:String)->Result<(),String>{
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
     let parsed=tauri::Url::parse(&uri).ok();
     // Both download callbacks must enforce the same narrowly scoped rule.
     let rule={let map=dl_bridge.downloads.lock().unwrap();map.get(&dl_id).and_then(|d|{
      let u=parsed.as_ref()?;
      if d.cancelled||!allowed_armed_download(d,u)||(!d.expected.is_empty()&&u.as_str()!=d.expected){return None}
      Some((d.limit,d.token.clone(),d.opaque_image&&opaque_blob_image(u)))
     })};
     let Some((limit,token,opaque_image))=rule else{a.SetCancel(true)?;return Ok(())};
     if opaque_image{
      let mut mime=PWSTR::null();op.MimeType(&mut mime)?;let mime=take_pwstr(mime).to_ascii_lowercase();
      if !mime.is_empty()&&mime!="application/octet-stream"&&!matches!(mime.as_str(),"image/png"|"image/jpeg"|"image/webp"|"image/gif"|"image/avif"|"image/bmp"){a.SetCancel(true)?;return Ok(())}
     }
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
 let started=std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d|d.as_millis()).unwrap_or(0);
 let id=format!("agent-preview-{started}-{}",b.seq.fetch_add(1,std::sync::atomic::Ordering::Relaxed));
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
 let _=w.destroy();
 // WebView2 holds its folder for a moment after the window is gone.
 tauri::async_runtime::spawn(async move{for _ in 0..20{if std::fs::remove_dir_all(&dir).is_ok()||!dir.exists(){return}tokio::time::sleep(Duration::from_millis(500)).await;}});
 result
}

async fn native(app:AppHandle,b:Arc<Bridge>,method:&str,p:Value)->Reply{
 if method.starts_with("dm-"){return dm::native_dm(app,b,method,p).await;} match method{
 "preview"=>preview(app,b,p).await,
 "resource-counts"=>{let views=app.webviews();let native_dm=views.keys().filter(|k|k.starts_with("native-dm-")&&!k.starts_with("native-dm-popup-")).count();let popups=views.keys().filter(|k|k.starts_with("native-dm-popup-")).count();Ok(json!({"webviews":views.len(),"windows":app.windows().len(),"nativeDm":native_dm,"dmPopups":popups,"armedDownloads":b.downloads.lock().unwrap().len()}))},
 "create"=>{
  let id=text(&p,"id")?.to_owned();let profile=text(&p,"profile")?;
  if !valid_label(&id)||!valid_profile(profile){return Err("Invalid profile".into())}
  let url=text(&p,"url")?; let local_qa=std::env::var("SYNERA_ORIGINAL_QA").ok().as_deref()==Some("1")&&id.starts_with("agent-provider-qa-")&&profile.starts_with("qa-original-")&&url=="about:blank";if !account_url(url)&&!local_qa{return Err("Only HTTPS service pages allowed".into())}
  let dir=b.root.join("profiles").join(profile);std::fs::create_dir_all(&dir).map_err(|e|e.to_string())?;
  let u=tauri::Url::parse(url).map_err(|e|e.to_string())?;
  // Only conversation windows are dockable. Login windows retain their existing
  // top-level authentication and popup handling. Reparenting an ordinary child
  // preserves the controller, navigation, JS state, and account profile.
  if p["dockable"].as_bool().unwrap_or(false)&&!p["authPopup"].as_bool().unwrap_or(false){
   let width=num(&p,"width",1280) as f64;let height=num(&p,"height",900) as f64;
   let home=WindowBuilder::new(&app,format!("{id}-win")).title(p["title"].as_str().unwrap_or("SYNERA account")).inner_size(width,height).visible(false).skip_taskbar(true).build().map_err(|e|e.to_string())?;
   let download_bridge=b.clone();let download_id=id.clone();
   let builder=WebviewBuilder::new(&id,WebviewUrl::External("about:blank".parse().unwrap())).data_directory(dir.clone()).on_navigation(|u|u.scheme()=="https"||u.as_str()=="about:blank").on_new_window(|_,_|tauri::webview::NewWindowResponse::Allow)
   .on_download(move |_view,event|{
    use tauri::webview::DownloadEvent;
    let mut map=download_bridge.downloads.lock().unwrap();
    match event {
     DownloadEvent::Requested{url,destination}=>{
      let Some(d)=map.get_mut(&download_id) else{return false};
      let allowed=allowed_armed_download(d,&url);let expected=d.expected.is_empty()||url.as_str()==d.expected;
      log_download_gate(&download_bridge.root,&d.service,"requested",&url,&format!("allowed={allowed} expected={expected} claimed={} cancelled={}",d.claimed,d.cancelled));
      if d.claimed||d.cancelled||!allowed||!expected{return false}
      d.claimed=true;d.expected=url.as_str().to_owned();*destination=d.path.clone();true
     }
     DownloadEvent::Finished{url,path,success}=>{
      if let Some(d)=map.remove(&download_id){
       let len=std::fs::metadata(&d.path).map(|m|m.len()).unwrap_or(0);
       let allowed=allowed_armed_download(&d,&url)&&url.as_str()==d.expected;let same=same_download_path(path.as_ref(),&d.path);
       let ok=success&&d.claimed&&!d.cancelled&&allowed&&same&&len>0&&len<=d.limit&&(!opaque_blob_image(&url)||opaque_image_signature(&d.path));
       log_download_gate(&download_bridge.root,&d.service,"finished",&url,&format!("success={success} claimed={} cancelled={} allowed={allowed} same_path={same} bytes={len} limit={} ok={ok}",d.claimed,d.cancelled,d.limit));
       if !ok{let _=std::fs::remove_file(&d.path);}
       let _=download_bridge.send(json!({"type":"download-event","token":d.token,"ok":ok,"size":len}));
      }true
     }
     _=>false
    }
   });
   let page=match home.add_child(builder,LogicalPosition::new(0.,0.),LogicalSize::new(width,height)){Ok(page)=>page,Err(e)=>{let _=home.destroy();return Err(e.to_string())}};
   if let Err(e)=set_webview_guards(&page,None).await{let _=home.destroy();return Err(e)}
   if let Err(e)=account_events(&page,b.clone(),id.clone()).await{let _=home.destroy();return Err(e)}
   if let Err(e)=page.navigate(u){let _=home.destroy();return Err(e.to_string())}
   let ww=home.clone();let resize_app=app.clone();let resize_id=id.clone();let close_id=id.clone();let close_bridge=b.clone();
   home.on_window_event(move |event|match event{WindowEvent::CloseRequested{api,..}=>{api.prevent_close();let _=ww.hide();let _=ww.set_skip_taskbar(true);let _=close_bridge.send(json!({"type":"window-hidden","id":close_id}));},WindowEvent::Resized(_)=>layout_browser(&resize_app,&resize_id),_=>{}});
   layout_browser(&app,&id);if p["visible"].as_bool().unwrap_or(false){let _=home.set_skip_taskbar(false);home.show().map_err(|e|e.to_string())?;}
   return Ok(json!({"id":id}));
  }
  let download_bridge=b.clone();let download_id=id.clone();
  let auth_popup=p["authPopup"].as_bool().unwrap_or(false);let popup_app=app.clone();let popup_dir=dir.clone();let parent_id=id.clone();let popup_seq=Arc::new(std::sync::atomic::AtomicU64::new(0));
  let w=WebviewWindowBuilder::new(&app,&id,WebviewUrl::External(tauri::Url::parse("about:blank").unwrap()))
   .on_download(move |_view,event|{
    use tauri::webview::DownloadEvent;
    let mut map=download_bridge.downloads.lock().unwrap();
    match event {
     DownloadEvent::Requested{url,destination}=>{
      let Some(d)=map.get_mut(&download_id) else{return false};
      let allowed=allowed_armed_download(d,&url);let expected=d.expected.is_empty()||url.as_str()==d.expected;
      log_download_gate(&download_bridge.root,&d.service,"requested",&url,&format!("allowed={allowed} expected={expected} claimed={} cancelled={}",d.claimed,d.cancelled));
      if d.claimed||d.cancelled||!allowed||!expected{return false}
      d.claimed=true;d.expected=url.as_str().to_owned();*destination=d.path.clone();true
     }
     DownloadEvent::Finished{url,path,success}=>{
      if let Some(d)=map.remove(&download_id){
       let len=std::fs::metadata(&d.path).map(|m|m.len()).unwrap_or(0);
       let allowed=allowed_armed_download(&d,&url)&&url.as_str()==d.expected;let same=same_download_path(path.as_ref(),&d.path);
       let ok=success&&d.claimed&&!d.cancelled&&allowed&&same&&len>0&&len<=d.limit&&(!opaque_blob_image(&url)||opaque_image_signature(&d.path));
       log_download_gate(&download_bridge.root,&d.service,"finished",&url,&format!("success={success} claimed={} cancelled={} allowed={allowed} same_path={same} bytes={len} limit={} ok={ok}",d.claimed,d.cancelled,d.limit));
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
  if let Err(e)=set_guards(&w,None).await{let _=w.destroy();return Err(e)} if let Err(e)=account_events(w.as_ref(),b.clone(),id.clone()).await{let _=w.destroy();return Err(e)} w.navigate(u).map_err(|e|e.to_string())?;let ww=w.clone();let bid=id.clone();let close_id=id.clone();let close_bridge=b.clone();
  w.on_window_event(move |event|if let WindowEvent::CloseRequested{api,..}=event{api.prevent_close();let _=ww.hide();let _=ww.set_skip_taskbar(true);let _=close_bridge.send(json!({"type":"window-hidden","id":close_id}));});
  Ok(json!({"id":bid}))
 }
 "download-arm"=>{
  let id=text(&p,"id")?;if !valid_label(id)||id.starts_with("agent-synera-browser-")||app.get_webview(id).is_none(){return Err("Invalid account window".into())}
  let service=text(&p,"service")?.to_owned();let token=text(&p,"token")?.to_owned();
  let limit=num(&p,"limit",0).min(50*1024*1024);
  let path=PathBuf::from(text(&p,"path")?);let parent=path.parent().ok_or("Invalid destination")?;
  let parent=parent.canonicalize().map_err(|e|e.to_string())?;
  let attachment_root=b.root.join("attachments").canonicalize().map_err(|e|e.to_string())?;
  if limit==0||!parent.starts_with(attachment_root)||path.exists(){return Err("Invalid download destination".into())}
  let mut map=b.downloads.lock().unwrap();if map.contains_key(id){return Err("Download already active".into())}
  let opaque_image=if p["opaqueImage"].as_bool()==Some(true){
   let view=app.get_webview(id).ok_or("Invalid account window")?;
   let current=view.url().map_err(|e|e.to_string())?;
   let source=tauri::Url::parse(p["source"].as_str().unwrap_or("")).map_err(|_|"Invalid image source")?;
   if service!="gemini"||current.scheme()!="https"||current.host_str()!=Some("gemini.google.com")||current.port().is_some()||!current.username().is_empty()||current.password().is_some()||!current.path().starts_with("/app/")||source.scheme()!="blob"||!allowed_download("gemini",&source)||source.origin()!=current.origin(){return Err("Opaque image download not authorized".into())}
   true
  }else{false};
  map.insert(id.to_owned(),Download{service,expected:p["expected"].as_str().unwrap_or("").to_owned(),token,path,limit,claimed:false,cancelled:false,opaque_image});Ok(json!(true))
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
  let profile=p["profile_id"].as_str().unwrap_or(&id);if !valid_label(profile)||!profile.starts_with("agent-synera-browser-")||(profile!=id&&!id.starts_with(&format!("{profile}-t-"))){return Err("Invalid browser profile".into())}let dir=b.root.join("synera-browser").join(profile);std::fs::create_dir_all(&dir).map_err(|e|e.to_string())?;
  let window=WindowBuilder::new(&app,format!("{id}-win"))
   .title(p["title"].as_str().unwrap_or("Browser SYNERA")).inner_size(1180.0,820.0)
   .visible(false).skip_taskbar(true)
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
 "browser-qa-bounds"=>{browser_qa_bounds(&app,text(&p,"id")?).await}
 "browser-park"=>{park_browser(&app,text(&p,"id")?)}
 "browser-dock"=>{let id=text(&p,"id")?;dock_browser(&app,id,&p["rect"])}
 "provider-dock"=>{let id=text(&p,"id")?;dock_provider(&app,id,&p["rect"])}
 "browser-bar"=>{
  let id=text(&p,"id")?;if !id.starts_with("agent-synera-browser-")||!valid_label(id){return Err("Invalid SYNERA browser window".into())}
  let label=serde_json::to_string(text(&p,"text")?).unwrap_or_else(|_|"\"\"".into());
  if let Some(bar)=app.get_webview(&format!("{id}-bar")){let _=bar.eval(format!("document.getElementById('addr').textContent={label}"));}
  Ok(json!(true))
 }
 "browser-navigate"=>{let u=text(&p,"url")?;let parsed=tauri::Url::parse(u).map_err(|e|e.to_string())?;let id=text(&p,"id")?.to_owned();if !((u=="about:blank"&&id.starts_with("agent-synera-browser-"))||(matches!(parsed.scheme(),"http"|"https")&&parsed.host_str().is_some()&&parsed.username().is_empty()&&parsed.password().is_none())){return Err("Browser SYNERA hanya membuka http/https tanpa kredensial di URL".into())}if browser_window(&app,&id).is_some(){layout_browser(&app,&id);let page=app.get_webview(&id).ok_or("Browser window closed")?;page.navigate(parsed).map_err(|e|e.to_string())?;}else{let w=win(&app,&p)?;w.set_skip_taskbar(false).map_err(|e|e.to_string())?;w.show().map_err(|e|e.to_string())?;w.navigate(parsed).map_err(|e|e.to_string())?;}Ok(json!(true))}
 "navigate"=>{let u=text(&p,"url")?;if !account_url(u){return Err("Invalid navigation URL".into())}let id=text(&p,"id")?;if !valid_label(id){return Err("Invalid account window".into())}app.get_webview(id).ok_or("Browser window closed")?.navigate(tauri::Url::parse(u).map_err(|e|e.to_string())?).map_err(|e|e.to_string())?;Ok(json!(true))}
 "cdp"=>{let id=text(&p,"id")?.to_owned();if !valid_label(&id){return Err("Invalid account window".into())}match app.get_webview_window(&id){Some(w)=>cdp(w,text(&p,"method")?.to_owned(),p["params"].clone()).await,None=>{let page=app.get_webview(&id).ok_or("Browser window closed")?;cdp_webview(page,text(&p,"method")?.to_owned(),p["params"].clone()).await}}}
 "url"=>{let id=text(&p,"id")?.to_owned();if !valid_label(&id){return Err("Invalid account window".into())}match app.get_webview_window(&id){Some(w)=>Ok(json!(w.url().map_err(|e|e.to_string())?.as_str())),None=>{let page=app.get_webview(&id).ok_or("Browser window closed")?;Ok(json!(page.url().map_err(|e|e.to_string())?.as_str()))}}}
 "focus-main"=>{if let Some(w)=app.get_window("main"){let _=w.set_focus();}Ok(json!(true))}
 "title"=>{let title=text(&p,"title")?;if title.len()>150{return Err("Invalid title".into())}let id=text(&p,"id")?.to_owned();if let Some(w)=browser_window(&app,&id){w.set_title(title).map_err(|e|e.to_string())?;}else{win(&app,&p)?.set_title(title).map_err(|e|e.to_string())?;}Ok(json!(true))}
 "show"=>{let id=text(&p,"id")?.to_owned();if let Some(w)=browser_window(&app,&id){undock_browser(&app,&id)?;let _=w.set_skip_taskbar(false);w.show().map_err(|e|e.to_string())?;let _=w.set_focus();layout_browser(&app,&id);}else{let w=win(&app,&p)?;w.set_skip_taskbar(false).map_err(|e|e.to_string())?;w.show().map_err(|e|e.to_string())?;w.set_focus().map_err(|e|e.to_string())?;}Ok(json!(true))}
 "hide"=>{let id=text(&p,"id")?.to_owned();if let Some(w)=browser_window(&app,&id){undock_browser(&app,&id)?;w.hide().map_err(|e|e.to_string())?;let _=w.set_skip_taskbar(true);}else{let w=win(&app,&p)?;w.hide().map_err(|e|e.to_string())?;let _=w.set_skip_taskbar(true);}Ok(json!(true))}
 "destroy"=>{let id=text(&p,"id")?.to_owned();if let Some(w)=browser_window(&app,&id){undock_browser(&app,&id)?;w.destroy().map_err(|e|e.to_string())?;}else if let Ok(w)=win(&app,&p){w.destroy().map_err(|e|e.to_string())?;}Ok(json!(true))}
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
 let timeout=if channel=="health:sample"{5}else{1800};
 let id=b.seq.fetch_add(1,std::sync::atomic::Ordering::Relaxed).to_string();
 let(tx,rx)=oneshot::channel();b.pending.lock().unwrap().insert(id.clone(),tx);
 if let Err(e)=b.send(json!({"type":"invoke","id":id,"channel":channel,"args":args})){b.pending.lock().unwrap().remove(&id);return Err(e);}
 // Only the read-only heartbeat gets a short timeout. Never shorten task IPC.
 let r=tokio::time::timeout(Duration::from_secs(timeout),rx).await;
 b.pending.lock().unwrap().remove(&id);
 r.map_err(|_|"Engine timeout".to_string())?.map_err(|_|"Engine disconnected".to_string())?
}
fn normal_path(p:PathBuf)->PathBuf{
 let s=p.to_string_lossy();
 if let Some(v)=s.strip_prefix(r"\\?\UNC\") {return PathBuf::from(format!(r"\\{}",v))}
 if let Some(v)=s.strip_prefix(r"\\?\") {return PathBuf::from(v)}
 p
}
// Startup times only (no content), so a slow start can be explained later.
fn boot_mark(root:&Path,label:&str){
 static T0:std::sync::OnceLock<std::time::Instant>=std::sync::OnceLock::new();
 let ms=T0.get_or_init(std::time::Instant::now).elapsed().as_millis();
 if let Ok(mut f)=std::fs::OpenOptions::new().create(true).append(true).open(root.join("startup.log")){let _=writeln!(f,"{ms} ms {label}");}
}
// Swaps the opening logo for the main window, once.
fn reveal(w:&WebviewWindow,logo:&splash::Splash){
 static DONE:std::sync::atomic::AtomicBool=std::sync::atomic::AtomicBool::new(false);
 if DONE.swap(true,std::sync::atomic::Ordering::SeqCst){return}
 let _=w.show();let _=w.set_focus();let logo=logo.clone();
 std::thread::spawn(move||{std::thread::sleep(Duration::from_millis(140));logo.close();});
}
// The local engine starts first and works while WebView2 is still opening.
// The window has the opening screen's colour, so it is never a white sheet.
fn open_main(app:&tauri::App,logo:splash::Splash)->Result<(),String>{
 let root=normal_path(app.path().app_local_data_dir().map_err(|e|e.to_string())?);
 std::fs::create_dir_all(&root).map_err(|e|e.to_string())?;
 let _=std::fs::write(root.join("startup.log"),"");boot_mark(&root,"setup entered");
 let messages=start(app.handle())?;
 let conf=app.config().app.windows.iter().find(|w|w.label=="main").cloned().ok_or("Main window configuration missing")?;
 let marks=root.clone();let shown=logo.clone();
 WebviewWindowBuilder::from_config(app.handle(),&conf).map_err(|e|e.to_string())?.on_page_load(move|w,p|match p.event(){tauri::webview::PageLoadEvent::Started=>boot_mark(&marks,"page started"),_=>{boot_mark(&marks,"page loaded");reveal(&w,&shown);}}).build().map_err(|e|{logo.close();e.to_string()})?;
 // The window must appear even if the page never reports that it loaded.
 let (late,logo)=(app.handle().clone(),logo.clone());std::thread::spawn(move||{std::thread::sleep(Duration::from_secs(8));if let Some(w)=late.get_webview_window("main"){reveal(&w,&logo)}});
 boot_mark(&root,"window ready");std::thread::spawn(messages);Ok(())
}
// Returns the message loop. It must start after the main window exists: engine
// requests that touch windows would otherwise race with its creation.
fn spawn_engine(root:&Path,runtime:&Path)->Result<(Child,ChildStdin,ChildStdout),String>{
 // Earlier messages stay readable: a crash must still be explainable after a restart.
 let log=root.join("engine-errors.log");
 if std::fs::metadata(&log).map(|m|m.len()>512*1024).unwrap_or(false){let _=std::fs::rename(&log,root.join("engine-errors.old.log"));}
 let errors=std::fs::OpenOptions::new().create(true).append(true).open(&log).map_err(|e|e.to_string())?;
 let mut c=Command::new(runtime.join("node.exe"));c.arg("engine.js").current_dir(runtime).env("SYNERA_DATA",root).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(errors);
 #[cfg(windows)] {use std::os::windows::process::CommandExt;c.creation_flags(0x08000000);}
 let mut child=c.spawn().map_err(|e|format!("Engine unavailable: {e}"))?;
 let input=child.stdin.take().ok_or("Engine stdin")?;let out=child.stdout.take().ok_or("Engine stdout")?;
 Ok((child,input,out))
}
// Preview browsers of an earlier run; their folders were still locked back then.
fn clear_old_previews(root:PathBuf){
 std::thread::spawn(move||if let Ok(list)=std::fs::read_dir(root.join("preview")){for e in list.flatten(){if e.file_name().to_string_lossy().starts_with("agent-preview-")&&e.file_type().map(|t|t.is_dir()).unwrap_or(false){let _=std::fs::remove_dir_all(e.path());}}});
}
// At most three new starts in ten minutes; after that something is really broken.
fn may_restart(recent:&mut Vec<std::time::Instant>,now:std::time::Instant)->bool{
 recent.retain(|t|now.duration_since(*t)<Duration::from_secs(600));if recent.len()>=3{return false}recent.push(now);true
}
// Windows the stopped engine was driving. The new one does not know them, and it
// opens its own with the same login profile when it needs them.
fn close_orphans(app:&AppHandle,b:&Bridge){
 for (label,view) in app.webviews(){if label!="main"&&view.window().label()=="main"{let _=view.close();}}
 for (label,w) in app.windows(){if label!="main"{let _=w.destroy();}}
 b.downloads.lock().unwrap().clear();if let Some(dm)=app.try_state::<dm::DmState>(){dm.clear();}
}
fn start(app:&AppHandle)->Result<Box<dyn FnOnce()+Send>,String>{
 let root=normal_path(app.path().app_local_data_dir().map_err(|e|e.to_string())?);std::fs::create_dir_all(&root).map_err(|e|e.to_string())?;
 let runtime=normal_path(app.path().resource_dir().map_err(|e|e.to_string())?).join("runtime");
 let runtime=if runtime.join("engine.js").exists(){runtime}else{Path::new(env!("CARGO_MANIFEST_DIR")).join("runtime")};
 clear_old_previews(root.clone());
 let (child,input,out)=spawn_engine(&root,&runtime)?;
 boot_mark(&root,&format!("engine started; node PID {}; runtime {}",child.id(),runtime.display()));
 let b=Arc::new(Bridge{downloads:Mutex::new(HashMap::new()),input:Mutex::new(input),child:Mutex::new(child),pending:Mutex::new(HashMap::new()),seq:std::sync::atomic::AtomicU64::new(1),closing:std::sync::atomic::AtomicBool::new(false),root});app.manage(b.clone());app.manage(dm::DmState::default());
 let a=app.clone();Ok(Box::new(move||{let (mut out,mut starts)=(out,Vec::new());loop{
  let mut reader=BufReader::new(out);let mut line=Vec::new();
  // Bytes, not text: one broken character must not end the connection.
  while{line.clear();matches!(reader.read_until(b'\n',&mut line),Ok(n) if n>0)}{
   if line.len()>100_000_000 {continue}
   let Ok(v)=serde_json::from_slice::<Value>(&line) else{continue};
   match v["type"].as_str(){
    Some("reply")=>{if let Some(tx)=b.pending.lock().unwrap().remove(v["id"].as_str().unwrap_or("")){let _=tx.send(if v["ok"]==true{Ok(v["value"].clone())}else{Err(v["error"].as_str().unwrap_or("Engine error").into())});}}
    Some("event")=>{if let Some(w)=a.get_window("main"){if let Some(name)=v["event"].as_str(){let _=w.emit(name,v["data"].clone());}}}
    Some("native")=>{let a=a.clone();let b=b.clone();tauri::async_runtime::spawn(async move{let r=native(a,b.clone(),v["method"].as_str().unwrap_or(""),v["params"].clone()).await;let _=b.send(match r{Ok(value)=>json!({"type":"native-reply","id":v["id"],"ok":true,"value":value}),Err(error)=>json!({"type":"native-reply","id":v["id"],"ok":false,"error":error})});});}
    _=>{}
   }
  }
  for (_,tx) in b.pending.lock().unwrap().drain(){let _=tx.send(Err("Local engine stopped".into()));}
  let closing=||b.closing.load(std::sync::atomic::Ordering::SeqCst);
  if closing(){return}
  let code={let mut c=b.child.lock().unwrap();let _=c.kill();c.wait().ok().and_then(|s|s.code())};
  boot_mark(&b.root,&format!("engine stopped, code {code:?}"));
  close_orphans(&a,&b);
  let tell=|last:bool|{if let Some(w)=a.get_window("main"){let _=w.emit("engine:state",json!({"restarted":!last,"final":last}));}};
  if !may_restart(&mut starts,std::time::Instant::now()){tell(true);return}
  std::thread::sleep(Duration::from_millis(700));if closing(){return}
  match spawn_engine(&b.root,&runtime){
   Ok((mut child,input,next))=>{
    boot_mark(&b.root,&format!("engine started again; node PID {}",child.id()));
    // The owner may have closed the app in this very moment.
    {let mut slot=b.child.lock().unwrap();if closing(){let _=child.kill();return}*slot=child;}
    *b.input.lock().unwrap()=input;out=next;tell(false);
   }
   Err(e)=>{boot_mark(&b.root,&e);tell(true);return}
  }
 }}))
}
// Asks the engine to finish and waits for it; killing it is only the last resort.
fn stop_engine(b:&Bridge){
 b.closing.store(true,std::sync::atomic::Ordering::SeqCst);let _=b.send(json!({"type":"shutdown"}));
 for _ in 0..50{if !matches!(b.child.lock().unwrap().try_wait(),Ok(None)){return}std::thread::sleep(Duration::from_millis(100));}
 let _=b.child.lock().unwrap().kill();
}
fn main(){
 let context=tauri::generate_context!();
 let Some(single)=single::acquire(&context.config().identifier,8000) else{return};
 let logo=splash::Splash::open();
 let app=tauri::Builder::default().on_window_event(|window,event|{if window.label()=="main"{if let WindowEvent::CloseRequested{api,..}=event{api.prevent_close();window.app_handle().exit(0);}}}).plugin(tauri_plugin_dialog::init()).invoke_handler(tauri::generate_handler![engine]).setup(move|app|{open_main(app,logo).map_err(std::io::Error::other)?;let a=app.handle().clone();single.on_request(move||if let Some(w)=a.get_window("main"){let _=w.unminimize();let _=w.show();let _=w.set_focus();});Ok(())}).build(context).expect("Failed to start SYNERA");
 app.run(|app,event|if let tauri::RunEvent::Exit=event{if let Some(b)=app.try_state::<Arc<Bridge>>(){stop_engine(&b);}});
}

#[cfg(test)]
mod engine_restart_tests {
 use super::*;
 #[test]
 fn a_crash_loop_ends(){
  let t=std::time::Instant::now();let mut v=Vec::new();
  assert!((0..3).all(|i|may_restart(&mut v,t+Duration::from_secs(i))));
  assert!(!may_restart(&mut v,t+Duration::from_secs(4)));
  assert!(may_restart(&mut v,t+Duration::from_secs(700)));
 }
}

#[cfg(test)]
mod download_gate_tests {
 use super::*;
 fn armed(service:&str,opaque_image:bool)->Download{
  Download{service:service.to_string(),expected:String::new(),token:"qa".into(),path:PathBuf::new(),limit:1024,claimed:false,cancelled:false,opaque_image}
 }
 #[test]
 fn opaque_blob_is_only_valid_for_explicit_gemini_image(){
  let u=tauri::Url::parse("blob:null/12345678-1234-4abc-8def-0123456789ab").unwrap();
  assert!(!allowed_download("gemini",&u));
  assert!(allowed_armed_download(&armed("gemini",true),&u));
  assert!(!allowed_armed_download(&armed("gemini",false),&u));
  assert!(!allowed_armed_download(&armed("muse",true),&u));
  assert!(!allowed_armed_download(&armed("chatgpt",true),&u));
  for bad in ["blob:null/not-a-uuid","blob:null/12345678-1234-4abc-8def-0123456789ab?x=1","blob:null/12345678-1234-4abc-8def-0123456789ab#x","blob:https://evil.example/12345678-1234-4abc-8def-0123456789ab","https://evil.example/x.png","file:///C:/secret.png"]{
   assert!(!allowed_armed_download(&armed("gemini",true),&tauri::Url::parse(bad).unwrap()),"{bad}");
  }
  assert!(allowed_armed_download(&armed("gemini",false),&tauri::Url::parse("blob:https://gemini.google.com/12345678-1234-4abc-8def-0123456789ab").unwrap()));
  assert!(allowed_armed_download(&armed("muse",false),&tauri::Url::parse("https://muse.ai/video.mp4").unwrap()));
 }
 #[test]
 fn opaque_image_requires_raster_signature(){
  let p=std::env::temp_dir().join(format!("synera-image-test-{}",std::process::id()));
  std::fs::write(&p,b"<html>not image</html>").unwrap();assert!(!opaque_image_signature(&p));
  std::fs::write(&p,b"\x89PNG\r\n\x1a\n\x00\x00\x00\x0dIHDR\x00\x00\x00\x01\x00\x00\x00\x01").unwrap();assert!(opaque_image_signature(&p));
  std::fs::write(&p,b"RIFF\x20\x00\x00\x00WEBPVP8X\x00\x00\x00\x00").unwrap();assert!(opaque_image_signature(&p));
  std::fs::remove_file(&p).unwrap();
 }
}
