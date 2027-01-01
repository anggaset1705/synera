// Opening logo drawn by the app itself. After a restart Windows can need several
// seconds to open WebView2; without this the owner looks at an empty window.
// It has its own thread, takes no input and always closes itself.
use std::sync::{atomic::{AtomicBool,Ordering::SeqCst},Arc};

#[derive(Clone)]
pub struct Splash(Arc<AtomicBool>);
impl Splash{
 pub fn close(&self){self.0.store(true,SeqCst)}
 pub fn open()->Self{
  let done=Arc::new(AtomicBool::new(false));
  #[cfg(windows)]{
   // Must be set before the first window, or the whole app would look blurry.
   unsafe{let _=windows::Win32::UI::HiDpi::SetProcessDpiAwarenessContext(windows::Win32::UI::HiDpi::DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);}
   let stop=done.clone();std::thread::spawn(move||{let _=win::run(&stop);});
  }
  Splash(done)
 }
}

// One pixel of the ring track: position in the picture, angle, coverage.
struct Dot{at:usize,angle:f32,cover:f32}
fn track(side:usize)->Vec<Dot>{
 let mid=(side as f32-1.0)/2.0;let radius=side as f32*150.0/440.0;let half=(side as f32*1.3/440.0).max(1.0);
 let mut v=Vec::new();
 for y in 0..side{for x in 0..side{
  let (dx,dy)=(x as f32-mid,y as f32-mid);let cover=(half+0.5-((dx*dx+dy*dy).sqrt()-radius).abs()).clamp(0.0,1.0);
  if cover>0.0{v.push(Dot{at:(y*side+x)*4,angle:dy.atan2(dx),cover})}
 }}
 v
}
// Premultiplied BGRA picture plus the moving light at `head` radians.
fn frame(base:&[u8],track:&[Dot],head:f32,out:&mut [u8]){
 const TURN:f32=std::f32::consts::TAU;const TAIL:f32=2.4;
 out.copy_from_slice(base);
 for d in track{
  let behind=(head-d.angle).rem_euclid(TURN);if behind>TAIL{continue}
  let t=1.0-behind/TAIL;let a=d.cover*t*t;let white=((t-0.9)*10.0).clamp(0.0,1.0);
  let rgb=[34.0+(255.0-34.0)*white,110.0+101.0*t+(255.0-211.0)*white,255.0];
  for (i,c) in [rgb[2],rgb[1],rgb[0]].iter().enumerate(){let p=&mut out[d.at+i];*p=(*p as f32*(1.0-a)+c.min(255.0)*a) as u8;}
 }
}
fn picture(side:usize)->Option<Vec<u8>>{
 let img=image::load_from_memory(include_bytes!("../icons/splash.png")).ok()?.to_rgba8();
 let img=image::imageops::resize(&img,side as u32,side as u32,image::imageops::FilterType::Triangle);
 let mut v=img.into_raw();
 for p in v.chunks_exact_mut(4){let a=p[3] as u32;let m=|c:u8|(c as u32*a/255) as u8;let (r,g,b)=(m(p[0]),m(p[1]),m(p[2]));p[0]=b;p[1]=g;p[2]=r;}
 Some(v)
}

#[cfg(windows)]
mod win{
 use super::*;
 use std::time::{Duration,Instant};
 use windows::core::{w,Result};
 use windows::Win32::{Foundation::*,Graphics::Gdi::*,System::LibraryLoader::GetModuleHandleW,UI::{HiDpi::GetDpiForSystem,WindowsAndMessaging::*}};
 unsafe extern "system" fn proc(h:HWND,m:u32,w:WPARAM,l:LPARAM)->LRESULT{unsafe{DefWindowProcW(h,m,w,l)}}
 pub fn run(stop:&AtomicBool)->Result<()>{unsafe{
  // Same size and place as the logo in renderer/index.html, so the change is not visible.
  let dpi=GetDpiForSystem().max(96) as i32;let side=(499*dpi/96) as usize;
  let Some(base)=picture(side) else{return Ok(())};
  let module:HINSTANCE=GetModuleHandleW(None)?.into();
  let class=WNDCLASSW{lpfnWndProc:Some(proc),hInstance:module,lpszClassName:w!("SyneraSplash"),hCursor:LoadCursorW(None,IDC_ARROW)?,..Default::default()};
  RegisterClassW(&class);
  let mut area=RECT{left:0,top:0,right:GetSystemMetrics(SM_CXSCREEN),bottom:GetSystemMetrics(SM_CYSCREEN)};
  let _=SystemParametersInfoW(SPI_GETWORKAREA,0,Some(&mut area as *mut _ as *mut _),SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS(0));
  let at=POINT{x:(area.left+area.right-side as i32)/2,y:(area.top+area.bottom-side as i32)/2-19*dpi/96};
  let hwnd=CreateWindowExW(WS_EX_LAYERED|WS_EX_TOOLWINDOW|WS_EX_TOPMOST|WS_EX_NOACTIVATE|WS_EX_TRANSPARENT,w!("SyneraSplash"),w!("SYNERA start"),WS_POPUP,at.x,at.y,side as i32,side as i32,None,None,Some(module),None)?;
  let screen=GetDC(None);let mem=CreateCompatibleDC(Some(screen));
  let info=BITMAPINFO{bmiHeader:BITMAPINFOHEADER{biSize:std::mem::size_of::<BITMAPINFOHEADER>() as u32,biWidth:side as i32,biHeight:-(side as i32),biPlanes:1,biBitCount:32,biCompression:BI_RGB.0,..Default::default()},..Default::default()};
  let mut bits=std::ptr::null_mut();
  let bmp=CreateDIBSection(Some(screen),&info,DIB_RGB_COLORS,&mut bits,None,0)?;let old=SelectObject(mem,bmp.into());
  let pixels=std::slice::from_raw_parts_mut(bits as *mut u8,side*side*4);
  let ring=track(side);let size=SIZE{cx:side as i32,cy:side as i32};let zero=POINT::default();
  let t0=Instant::now();let mut leaving:Option<Instant>=None;
  loop{
   let mut msg=MSG::default();while PeekMessageW(&mut msg,None,0,0,PM_REMOVE).as_bool(){DispatchMessageW(&msg);}
   // 90 s is only a safety net; normally the main window closes it.
   if leaving.is_none()&&(stop.load(SeqCst)||t0.elapsed()>Duration::from_secs(90)){leaving=Some(Instant::now())}
   let alpha=match leaving{Some(t)=>1.0-t.elapsed().as_secs_f32()/0.18,None=>(t0.elapsed().as_secs_f32()/0.16).min(1.0)};
   if alpha<=0.0{break}
   frame(&base,&ring,t0.elapsed().as_secs_f32()*2.4-1.6,pixels);
   let blend=BLENDFUNCTION{BlendOp:AC_SRC_OVER as u8,BlendFlags:0,SourceConstantAlpha:(alpha*255.0) as u8,AlphaFormat:AC_SRC_ALPHA as u8};
   let _=UpdateLayeredWindow(hwnd,Some(screen),Some(&at),Some(&size),Some(mem),Some(&zero),COLORREF(0),Some(&blend),ULW_ALPHA);
   let _=ShowWindow(hwnd,SW_SHOWNOACTIVATE);
   std::thread::sleep(Duration::from_millis(16));
  }
  let _=DestroyWindow(hwnd);SelectObject(mem,old);let _=DeleteObject(bmp.into());let _=DeleteDC(mem);ReleaseDC(None,screen);Ok(())
 }}
}

#[cfg(test)]
mod tests{
 use super::*;
 #[test]
 fn light_moves_and_stays_on_the_ring(){
  let side=220;let base=picture(side).expect("splash picture");assert_eq!(base.len(),side*side*4);
  let ring=track(side);let (mut a,mut b)=(base.clone(),base.clone());frame(&base,&ring,0.0,&mut a);frame(&base,&ring,1.5,&mut b);assert_ne!(a,b);
  let on:std::collections::HashSet<usize>=ring.iter().map(|d|d.at/4).collect();
  assert!(a.chunks(4).zip(base.chunks(4)).enumerate().all(|(i,(x,y))|x==y||on.contains(&i)));
  // Corners stay transparent so the rounded card has no square edge.
  assert_eq!(&base[..4],&[0,0,0,0]);
 }
}
