// One SYNERA per data folder. Two copies would write the same rooms, chats and
// send receipts. The second one asks the first to come forward and leaves; when
// the first is just closing (an update, a quick reopen), the second takes over.
use windows::core::{HSTRING,PCWSTR};
use windows::Win32::{Foundation::{HANDLE,WAIT_ABANDONED,WAIT_OBJECT_0},System::Threading::{CreateEventW,CreateMutexW,SetEvent,WaitForSingleObject,INFINITE},UI::WindowsAndMessaging::{AllowSetForegroundWindow,ASFW_ANY}};

pub struct Guard{show:isize}
fn name(kind:&str,id:&str)->HSTRING{HSTRING::from(format!("Local\\{id}-{kind}"))}
// None: another copy is open and stays open.
pub fn acquire(id:&str,patience_ms:u32)->Option<Guard>{unsafe{
 let show=CreateEventW(None,false,false,PCWSTR(name("show",id).as_ptr())).ok()?;
 // The mutex is held until this process ends, so it is never closed here.
 let mutex=CreateMutexW(None,false,PCWSTR(name("open",id).as_ptr())).ok()?;
 let mine=|ms:u32|{let r=WaitForSingleObject(mutex,ms);r==WAIT_OBJECT_0||r==WAIT_ABANDONED};
 if !mine(0){
  let _=AllowSetForegroundWindow(ASFW_ANY);let _=SetEvent(show);
  if !mine(patience_ms){return None}
  // Our own request must not pop the window up again.
  let _=WaitForSingleObject(show,0);
 }
 Some(Guard{show:show.0 as isize})
}}
impl Guard{
 // Calls `front` every time another start asks for the window.
 pub fn on_request(&self,front:impl Fn()+Send+'static){
  let show=self.show;
  std::thread::spawn(move||loop{if unsafe{WaitForSingleObject(HANDLE(show as *mut _),INFINITE)}!=WAIT_OBJECT_0{return}front();});
 }
}

#[cfg(test)]
mod tests{
 use super::*;
 #[test]
 fn second_copy_asks_the_first_and_leaves(){
  let id=format!("synera-single-test-{}",std::process::id());
  let first=acquire(&id,0).expect("first copy");
  let (tx,rx)=std::sync::mpsc::channel();first.on_request(move||{let _=tx.send(());});
  let other=id.clone();assert!(std::thread::spawn(move||acquire(&other,50).is_none()).join().unwrap());
  rx.recv_timeout(std::time::Duration::from_secs(5)).expect("first copy was asked");
  // Another data folder is independent (QA build next to the installed app).
  let qa=format!("{id}-qa");assert!(std::thread::spawn(move||acquire(&qa,0).is_some()).join().unwrap());
 }
 #[test]
 fn a_closing_copy_is_followed_by_the_next(){
  let id=format!("synera-follow-test-{}",std::process::id());let own=id.clone();
  let closing=std::thread::spawn(move||{let g=acquire(&own,0);std::thread::sleep(std::time::Duration::from_millis(300));g.is_some()});
  std::thread::sleep(std::time::Duration::from_millis(100));
  assert!(acquire(&id,3000).is_some());assert!(closing.join().unwrap());
 }
}
