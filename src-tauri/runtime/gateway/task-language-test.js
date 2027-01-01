'use strict';
const assert=require('node:assert/strict'),fs=require('fs'),os=require('os'),path=require('path');
const {detect,readOnlyAsked,mediaAsked}=require('./task-language');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'synera-lang-'));fs.mkdirSync(path.join(root,'docs'));fs.writeFileSync(path.join(root,'docs','plan.md'),'# plan\n');
// [language, read-only request, write request, read request without a path, ordinary chat]
const L=[
['en','Read docs/plan.md and count the tasks. Change nothing.','Create notes.txt with a short summary','List the files in this folder','What is the capital of France?'],
['id','Baca docs/plan.md dan hitung tugasnya. Jangan ubah apa pun.','Buat file catatan.txt berisi ringkasan','Periksa folder proyek ini','Apa ibu kota Prancis?'],
['ms','Semak docs/plan.md dan kira tugasan. Jangan ubah apa-apa.','Buat fail nota.txt','Senaraikan fail dalam projek ini','Siapa nama awak?'],
['de','Lies docs/plan.md und zähle die Aufgaben. Ändere nichts.','Erstelle notizen.txt mit einer kurzen Zusammenfassung','Liste die Dateien in diesem Ordner auf','Wie heißt die Hauptstadt von Frankreich?'],
['fr','Lis docs/plan.md et compte les tâches. Ne modifie rien.','Crée notes.txt avec un court résumé','Vérifie les fichiers de ce dossier','Quelle est la capitale de la France ?'],
['es','Lee docs/plan.md y cuenta las tareas. No cambies nada.','Crea notas.txt con un breve resumen','Revisa los archivos de esta carpeta','¿Cuál es la capital de Francia?'],
['pt','Leia docs/plan.md e conte as tarefas. Não altere nada.','Crie notas.txt com um resumo curto','Verifique os arquivos desta pasta','Qual é a capital da França?'],
['it','Leggi docs/plan.md e conta le attività. Non modificare nulla.','Scrivi note.txt con un breve riassunto','Controlla i file in questa cartella','Come si chiama la capitale della Francia?'],
['nl','Lees docs/plan.md en tel de taken. Wijzig niets.','Maak notities.txt met een korte samenvatting','Controleer de bestanden in deze map','Wat is de hoofdstad van Frankrijk?'],
['sv','Läs docs/plan.md och räkna uppgifterna. Ändra ingenting.','Skapa anteckningar.txt med en kort sammanfattning','Granska filerna i projektet','Vad heter huvudstaden i Frankrike?'],
['da','Læs docs/plan.md og tæl opgaverne. Ændr intet.','Opret noter.txt med et kort resume','Gennemgå filer i projektet','Hvad hedder hovedstaden i Frankrig?'],
['no','Les docs/plan.md og tell oppgavene. Ikke endre noe.','Opprett notater.txt med et kort sammendrag','Kontroller filer i mappen','Hva heter hovedstaden i Frankrike?'],
['pl','Przeczytaj docs/plan.md i policz zadania. Niczego nie zmieniaj.','Utwórz notatki.txt z krótkim podsumowaniem','Sprawdź pliki w tym folderze','Jak nazywa się stolica Francji?'],
['cs','Přečti docs/plan.md a spočítej úkoly. Nic neměň.','Vytvoř poznamky.txt s krátkým shrnutím','Zkontroluj soubory v projektu','Jak se jmenuje hlavní město Francie?'],
['ro','Citește docs/plan.md și numără sarcinile. Nu modifica nimic.','Creează note.txt cu un scurt rezumat','Verifică fișierele din proiect','Care este capitala Franței?'],
['hu','Olvasd el a docs/plan.md fájlt és számold meg a feladatokat. Ne változtass semmit.','Hozz létre jegyzet.txt fájlt','Ellenőrizd a fájlokat','Mi Franciaország fővárosa?'],
['fi','Lue docs/plan.md ja laske tehtävät. Älä muuta mitään.','Luo muistio.txt lyhyellä yhteenvedolla','Tarkista tiedostot','Mikä on Ranskan pääkaupunki?'],
['tr','docs/plan.md dosyasını oku ve görevleri say. Hiçbir şeyi değiştirme.','Kısa bir özetle notlar.txt oluştur','Bu klasördeki dosyaları listele','Fransa’nın başkenti neresi?'],
['vi','Đọc docs/plan.md và đếm các nhiệm vụ. Không thay đổi gì.','Tạo ghichu.txt với bản tóm tắt ngắn','Kiểm tra các tệp trong thư mục này','Thủ đô của Pháp là gì?'],
['ru','Прочитай docs/plan.md и посчитай задачи. Ничего не меняй.','Создай notes.txt с кратким содержанием','Проверь файлы в этой папке','Как называется столица Франции?'],
['uk','Прочитай docs/plan.md і порахуй завдання. Нічого не змінюй.','Створи notes.txt з коротким підсумком','Перевір файли в цій теці','Як називається столиця Франції?'],
['el','Διάβασε το docs/plan.md και μέτρησε τις εργασίες. Μην αλλάξεις τίποτα.','Γράψε notes.txt με μια σύντομη περίληψη','Έλεγξε τα αρχεία','Πώς λέγεται η πρωτεύουσα της Γαλλίας;'],
['ar','اقرأ docs/plan.md واحسب المهام. لا تغير أي شيء.','أنشئ notes.txt بملخص قصير','افحص الملفات في هذا المجلد','ما هي عاصمة فرنسا؟'],
['he','קרא את docs/plan.md וספור את המשימות. אל תשנה כלום.','כתוב notes.txt עם סיכום קצר','בדוק את הקבצים בתיקייה','מה בירת צרפת?'],
['fa','docs/plan.md را بخوان و کارها را بشمار. چیزی را تغییر نده.','یک notes.txt با خلاصه کوتاه ایجاد کن','فایل‌ها را بررسی کن','پایتخت فرانسه کجاست؟'],
['hi','docs/plan.md पढ़ो और कार्य गिनो। कुछ मत बदलो।','notes.txt बनाओ जिसमें छोटा सारांश हो','इस फ़ोल्डर की फ़ाइलें जाँचो','फ्रांस की राजधानी क्या है?'],
['bn','docs/plan.md পড়ুন এবং কাজ গুনুন। কিছু পরিবর্তন করবেন না।','notes.txt তৈরি করুন','এই ফোল্ডারের ফাইল পড়ুন','ফ্রান্সের রাজধানী কোথায়?'],
['ja','docs/plan.mdを読んでタスクを数えてください。何も変更しないでください。','短い要約でnotes.txtを作成してください','このフォルダのファイルを確認してください','フランスの首都はどこですか？'],
['ko','docs/plan.md를 읽고 작업 수를 세어 주세요. 아무것도 변경하지 마세요.','짧은 요약으로 notes.txt를 만들어 주세요','이 폴더의 파일을 확인해 주세요','프랑스의 수도는 어디인가요?'],
['zh','读取docs/plan.md并统计任务数量。不要修改任何内容。','创建notes.txt并写一个简短摘要','检查这个项目的文件','法国的首都是哪里？'],
['zh-Hant','閱讀 docs/plan.md 並統計任務數量。不要更改任何檔案。','建立 notes.txt 並寫一個簡短摘要','檢查這個專案的檔案','法國的首都是哪裡？'],
['th','อ่าน docs/plan.md แล้วนับงาน ห้ามแก้ไขอะไร','สร้าง notes.txt พร้อมสรุปสั้น ๆ','ตรวจสอบไฟล์ในโฟลเดอร์นี้','เมืองหลวงของฝรั่งเศสคืออะไร'],
['tl','Basahin ang docs/plan.md at bilangin ang mga gawain. Huwag baguhin ang anuman.','Gumawa ng notes.txt na may maikling buod','Suriin ang mga file sa project','Ano ang kabisera ng France?'],
];
const bad=[];const want=(lang,kind,text,mode)=>{const got=detect(text,{root})?.mode||null;if(got!==mode)bad.push([lang,kind,got,mode,text].join(' | '));};
for(const [lang,ro,wr,list,chat] of L){want(lang,'read-only',ro,'read-only');want(lang,'write',wr,'files');want(lang,'no path',list,'read-only');want(lang,'chat',chat,null);if(!readOnlyAsked(ro))bad.push(lang+' | readOnlyAsked | '+ro);if(readOnlyAsked(wr))bad.push(lang+' | write seen as read-only | '+wr);}
// A language with no word list still works through the real project path.
want('sw','path only','Soma docs/plan.md kisha uhesabu kazi zote.','read-only');want('xx','path only','Tolong bacain dong docs/plan.md bos','read-only');
// Partial constraints stay write tasks.
want('en','partial','Add a line to docs/plan.md, do not change the other lines.','files');want('de','partial','Füge in docs/plan.md eine Zeile hinzu, aber ändere die anderen Zeilen nicht.','files');want('id','partial','Tambahkan satu baris di docs/plan.md, jangan ubah baris lama.','files');want('ja','partial','docs/plan.mdに1行追加してください。他の行は変更しないでください。','files');
// Ordinary conversation is not hijacked by a selected folder.
for(const x of ['Hello, how are you?','Danke, das war sehr hilfreich!','Erzähl mir einen Witz','Merci beaucoup pour ton aide','Can you explain the CAP theorem?','Wie erstelle ich eine Datei in Python?','How do I create main.py?','Comment créer un fichier ?','Tell me about the Manhattan project','Explique le projet Manhattan','Terima kasih bos','¿Qué es React?','Schreib mir ein Gedicht über den Herbst','写一首关于秋天的诗','Read https://example.com/docs/index.html'])want('-','chat',x,null);
// Never follow a path outside the project.
want('-','outside','../../secret.bin',null);
for(const x of ['Erstelle ein Bild von einer Katze','Crée une image de chat','Dibuja una imagen de un gato','猫の画像を作成して','画一张猫的图片','고양이 그림을 그려 줘','Нарисуй картинку с котом','ارسم صورة قطة'])if(!mediaAsked(x))bad.push('media | '+x);
for(const x of ['Beschreibe das Bild','Danke für das Bild','Erstelle notizen.txt über Bilder','Wie erstelle ich ein Bild?'])if(mediaAsked(x))bad.push('not media | '+x);
fs.rmSync(root,{recursive:true,force:true});
if(bad.length){console.error(bad.join('\n'));process.exit(1);}
console.log('PASS '+L.length+' languages: read-only, write, folder-only and ordinary chat; path-only fallback, partial constraints');
