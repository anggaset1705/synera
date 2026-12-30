'use strict';
// Language-independent recognition of local file tasks.
// Strongest signal: a file or folder that really exists in the selected
// project. Word lists only add verbs and nouns; an unknown language can always
// use the "File task" button or /task, which never depends on wording.
const fs=require('fs'),path=require('path');
const EXT='txt|md|mdx|rst|json|jsonc|js|mjs|cjs|ts|jsx|tsx|html?|css|scss|sass|less|vue|svelte|py|rs|go|java|kt|swift|cc|cpp|hpp|cs|php|rb|sh|ps1|bat|toml|yaml|yml|ini|cfg|conf|env|sql|xml|svg|csv|tsv|log|lock|gradle|dart|lua|ipynb';
const FILE=new RegExp('(?:[\\p{L}\\p{N}_.@-]+[\\\\/])*[\\p{L}\\p{N}_@-][\\p{L}\\p{N}_.@-]*\\.(?:'+EXT+')(?![A-Za-z0-9_])','iu');
const words=(...lists)=>new RegExp('(?<![\\p{L}\\p{M}\\p{N}_])(?:'+lists.map(x=>x.trim().replace(/\s*\n\s*/g,'|')).join('|')+')(?![\\p{L}\\p{N}_])','iu');
const parts=(...lists)=>new RegExp('(?:'+lists.map(x=>x.trim().replace(/\s*\n\s*/g,'|')).join('|')+')','u');
// Clear "work with the files" verbs. Enough together with a plain noun such as
// "file" or "project"; softer verbs below also need a real file name.
const READ=words(String.raw`
read|check|inspect|audit|list|count|review|examine|verify
baca(?:kan|lah)?|periksa|cek(?:kan)?|teliti|hitung(?:lah|kan)?|inventaris|kira|semak|senaraikan
lies|lese[nt]?|prüfe?n?|überprüfe?n?|zähle?n?|untersuche?n?|auflisten|liste
lis|lire|lisez|vérifie[rz]?|compte[rz]?|examine[rz]?|liste[rz]
lee|leer|lea|revisa[r]?|revise|verifica[r]?|comprueba|comprobar|cuenta|cuente|contar|examina[r]?|listar
leia|ler|verifique|conte|examine|confira|liste
leggi|leggere|controlla(?:re)?|verificare|conta(?:re)?|esamina(?:re)?|elenca(?:re)?
lees|lezen|controleer|controleren|tellen|onderzoek|inspecteer
läs|læs|kontrollera|kontroller|räkna|granska|gennemgå
przeczytaj|czytaj|sprawdź|policz|wypisz|przejrzyj
přečti|přečtěte|zkontroluj|spočítej|vypiš|prečítaj|skontroluj|spočítaj
citește|citeste|verifică|numără|listează
olvasd|olvassa|ellenőrizd|számold|listázd
lue|tarkista|laske|listaa
oku|okuyun|kontrol et|incele|listele
đọc|kiểm tra|đếm|liệt kê
прочита\p{L}*|прочти|прочтите|проверь|проверьте|проверить|посчитай\p{L}*|сосчитай\p{L}*|подсчитай\p{L}*|перечисли\p{L}*|изучи\p{L}*
перевір\p{L}*|порахуй\p{L}*|перелічи\p{L}*
διάβασε|έλεγξε|μέτρησε
اقرأ|إقرأ|افحص|تحقق|راجع|احسب|قراءة
קרא|תקרא|בדוק|תבדוק|ספור
بخوان|بررسی کن|بشمار
basahin|suriin|bilangin|ilista
`),READ_CJK=parts(String.raw`
読んで|読み込|読む|読み取|確認し|数えて|数える|チェックし|一覧に
읽어|읽고|확인해|확인하|세어|세고|검토해
读取|讀取|阅读|閱讀|查看|检查|檢查|数一下|統計|统计|列出|读一下|读|讀
อ่าน|ตรวจสอบ|นับ
पढ़|जाँच|जांच|गिन|পড়|গুন|গণনা
`);
const SOFT=words(String.raw`
analy[sz]e|summari[sz]e|show|find|search|explain|compare|open|look at|describe
analisis|ringkas(?:kan)?|rangkum|jelaskan|cari(?:kan)?|bandingkan|lihat|tampilkan|sebutkan
analysiere?n?|zusammenfassen|fasse|erkläre?n?|suche?n?|finde?n?|vergleiche?n?|zeige?n?|öffne?n?|schau|beschreibe?n?
analyse[rz]?|résume[rz]?|explique[rz]?|cherche[rz]?|trouve[rz]?|compare[rz]?|montre[rz]?|affiche[rz]?|ouvre[rz]?
analiza[r]?|resume|resumir|explica[r]?|busca[r]?|encuentra|compara[r]?|muestra|mostrar|abre|abrir
analise|analisar|resuma|explique|explicar|procure|encontre|mostre|abra
analizza(?:re)?|riassumi|spiega(?:re)?|cerca(?:re)?|trova(?:re)?|confronta|mostra(?:re)?|apri
analyseer|samenvatten|zoek|vind|vergelijk|toon|bekijk
analysera|sammanfatta|opsummer|oppsummer|förklara|forklar|visa
przeanalizuj|podsumuj|wyjaśnij|znajdź|porównaj|pokaż|otwórz|analyzuj|shrň|vysvětli|najdi|porovnej|ukaž
analizează|rezumă|explică|caută|găsește|compară|arată|elemezd|foglald|keresd|mutasd|analysoi|tiivistä|selitä|etsi|vertaa|näytä
özetle|açıkla|analiz et|karşılaştır|göster|phân tích|tóm tắt|giải thích|tìm|so sánh|hiển thị|xem
проанализируй\p{L}*|обобщи\p{L}*|объясни\p{L}*|найди\p{L}*|сравни\p{L}*|покажи\p{L}*|открой\p{L}*|поясни\p{L}*|знайди\p{L}*
ανάλυσε|δείξε|βρες|اعرض|حلل|لخص|اشرح|ابحث|قارن|נתח|סכם|הצג|מצא|خلاصه کن|نشان بده|پیدا کن|ipakita|hanapin
`),SOFT_CJK=parts(String.raw`
分析|要約|説明し|調べ|検索|比較し|表示し|見せて|レビュー|분석|요약|설명해|찾아|비교해|보여|总结|總結|解释|解釋|查找|搜索|搜尋|比较|比較|审查|打开|打開|แสดง|วิเคราะห์|สรุป|ค้นหา|อธิบาย|विश्लेषण|सारांश|दिखा|खोज|সারাংশ|দেখা
`);
const WRITE=words(String.raw`
create|modify|write|fix|update|build|edit|add|remove|delete|rename|replace|change|insert|append|implement|refactor|generate|convert|translate|make|move
buat(?:kan|lah)?|bikin(?:kan)?|tambah(?:kan|lah)?|ubah(?:lah)?|edit|perbaiki|ganti(?:kan)?|tulis(?:kan|lah)?|implementasikan|kerjakan|bangun|hapus|simpan|pindahkan|sisipkan|terjemahkan|padam|tukar
erstelle?n?|erzeuge?n?|schreibe?n?|ändere?|ändern|bearbeite?n?|füge|hinzufügen|ergänze?n?|ersetze?n?|lösche?n?|entferne?n?|behebe?n?|korrigiere?n?|repariere?n?|aktualisiere?n?|baue?n?|implementiere?n?|umbenennen|benenne|verschiebe?n?|speichere?|übersetze?n?|generiere?n?
crée|créer|créez|écris|écrire|écrivez|modifie[rz]?|change[rz]|ajoute[rz]?|remplace[rz]?|supprime[rz]?|corrige[rz]?|répare[rz]?|mets à jour|mettre à jour|implémente[rz]?|renomme[rz]?|déplace[rz]?|enregistre[rz]?|traduis|génère[rz]?|générer
crea|crear|cree|escribe|escribir|escriba|modifica[r]?|modifique|cambia[r]?|cambie|añade|añadir|agrega[r]?|reemplaza[r]?|elimina[r]?|borra[r]?|corrige|corregir|arregla[r]?|actualiza[r]?|implementa[r]?|renombra[r]?|mueve|guarda[r]?|traduce|genera[r]?
crie|criar|escreva|escrever|modificar|altere|alterar|mude|adicione|adicionar|acrescente|substitua|exclua|apague|remova|corrija|corrigir|conserte|atualize|atualizar|implemente|renomeie|mova|salve|traduza|gere
creare|scrivi|scrivere|modificare|cambiare|aggiungi|aggiungere|sostituisci|cancella|rimuovi|correggi|ripara|aggiorna(?:re)?|implementare|rinomina|sposta|salva|traduci
maak|schrijf|wijzig|verander|bewerk|voeg|vervang|verwijder|herstel|repareer|corrigeer|bouw|implementeer|hernoem|verplaats|vertaal
skapa|skriv|ändra|lägg till|ersätt|ta bort|radera|fixa|uppdatera|opret|rediger|ændr|tilføj|erstat|slet|opdater|opprett|endre|legg til|erstatt|slett|oppdater
utwórz|stwórz|napisz|zmień|edytuj|dodaj|zamień|zastąp|usuń|skasuj|napraw|popraw|zaktualizuj|zbuduj|zaimplementuj|przenieś|zapisz|przetłumacz
vytvoř|vytvor|napiš|napíš|změň|zmeň|uprav|přidej|pridaj|nahraď|smaž|odstraň|oprav|aktualizuj|přesuň|ulož|přelož
creează|scrie|modifică|schimbă|adaugă|înlocuiește|șterge|elimină|corectează|repară|actualizează|implementează
hozz létre|készíts|írd|írj|módosítsd|változtasd|add hozzá|cseréld|töröld|javítsd|frissítsd
luo|kirjoita|muuta|muokkaa|lisää|korvaa|poista|korjaa|päivitä|rakenna|toteuta
oluştur|yaz|değiştir|düzenle|ekle|sil|kaldır|düzelt|onar|güncelle|kaydet
tạo|viết|sửa|thay đổi|chỉnh sửa|thêm|thay thế|xóa|xoá|cập nhật|xây dựng|triển khai|đổi tên|lưu|dịch
созда(?:й|йте|ть)|напиши\p{L}*|запиши\p{L}*|измени\p{L}*|поменяй\p{L}*|отредактируй\p{L}*|добавь\p{L}*|добавить|замени\p{L}*|удали\p{L}*|исправь\p{L}*|исправить|почини\p{L}*|обнови\p{L}*|реализуй\p{L}*|переименуй\p{L}*|перемести\p{L}*|сохрани\p{L}*|переведи\p{L}*|сделай\p{L}*
створи\p{L}*|зміни|змініть|відредагуй|додай\p{L}*|заміни\p{L}*|видали\p{L}*|виправ\p{L}*|онови\p{L}*|збережи\p{L}*
δημιούργησε|γράψε|άλλαξε|τροποποίησε|πρόσθεσε|διάγραψε|διόρθωσε|ενημέρωσε
أنشئ|انشئ|اكتب|عدل|عدّل|غيّر|أضف|اضف|استبدل|احذف|أصلح|اصلح|حدّث|احفظ|ترجم
צור|תיצור|כתוב|תכתוב|ערוך|הוסף|תוסיף|החלף|מחק|תמחק|תקן|עדכן
ایجاد کن|بساز|بنویس|تغییر بده|ویرایش کن|اضافه کن|جایگزین کن|حذف کن|اصلاح کن
gumawa|gawin|isulat|baguhin|idagdag|palitan|burahin|ayusin
`),WRITE_CJK=parts(String.raw`
作成|作って|作る|書いて|書き込|変更|編集|追加|置換|置き換|削除|修正|直して|更新|実装|保存|翻訳し
만들|작성|생성|수정|변경|편집|추가|교체|바꿔|삭제|고쳐|업데이트|구현|저장해|번역해
创建|創建|建立|新建|写入|寫入|编写|撰写|写一|寫一|修改|更改|改成|编辑|編輯|添加|新增|增加|替换|替換|删除|刪除|修复|修復|更新|实现|重构|保存|翻译|翻譯|生成
สร้าง|เขียน|แก้ไข|เปลี่ยน|เพิ่ม|แทนที่|ลบ|อัปเดต|บันทึก
बनाओ|बनाएँ|बनाएं|बनाइए|लिखो|लिखें|लिखिए|बदलो|बदलें|जोड़|हटा|ठीक कर|सुधार|अपडेट|তৈরি|লিখ|পরিবর্তন|যোগ কর|মুছ|ঠিক কর
`);
const NOUN=words(String.raw`
files?|folders?|director(?:y|ies)|project|repo|repository|source code|codebase|berkas|direktori|proyek|projek|fail
datei(?:en)?|ordnern?|verzeichnis(?:se)?|projekt(?:s|es)?|quellcode|projektordner
fichiers?|dossiers?|répertoires?|projet|dépôt
archivos?|ficheros?|carpetas?|directorios?|proyecto|repositorio
arquivos?|ficheiros?|pastas?|diretórios?|projeto|repositório
cartell[ae]|progetto|bestand(?:en)?|mapp(?:en|ar)|filen|filer|filerna|mappe
pliki?|plików|folderze?|katalog(?:u|i|ów)?|projekcie
soubory?|souborů|složk[ayu]|adresář\p{L}*|súbory?|fișier(?:e|ul|ele)?|dosar(?:ul)?|proiect(?:ul)?|fájl(?:t|ok|okat)?|mappában|tiedosto(?:t|n|ja)?|kansio(?:n|ssa)?|projekti(?:n|ssa)?
dosya(?:yı|ları|lar|sını)?|klasör(?:ü|deki)?|proje(?:yi|deki)?
tệp|tập tin|thư mục|dự án|mã nguồn
файл\p{L}*|папк\p{L}*|каталог\p{L}*|проект\p{L}*|репозитори\p{L}*|проєкт\p{L}*|тек[уаиі]
αρχεί\p{L}*|φάκελ\p{L}*
(?:ال)?ملف\p{L}*|(?:ال)?مجلد\p{L}*|(?:ال)?مشروع|(?:ال)?مستودع|הקובץ|קובץ|קבצים|הקבצים|תיקיי?ה|פרויקט|הפרויקט|فایل\p{L}*|پوشه|پروژه
`),NOUN_CJK=parts(String.raw`
ファイル|フォルダ|ディレクトリ|プロジェクト|リポジトリ|ソースコード
파일|폴더|디렉터리|디렉토리|프로젝트|저장소|소스 코드
文件|檔案|資料夾|目录|目錄|项目|專案|仓库|倉庫|源代码|程式碼
ไฟล์|โฟลเดอร์|โปรเจกต์|โครงการ
फ़ाइल|फाइल|फ़ोल्डर|फोल्डर|प्रोजेक्ट|परियोजना|ফাইল|ফোল্ডার|প্রকল্প
`);
// Whole negated clauses ("Ändere nichts", "không thay đổi gì", "何も変更しない").
const B='(?<![\\p{L}\\p{N}_])',E='(?![\\p{L}\\p{N}_])',near='[^.,;:!?\\n]{0,40}?';
const NEGATED=[
 B+"(?:do not|don['’]?t|dont|never|without|please do not)\\s+(?:\\p{L}+ly\\s+)?(?:mak(?:e|ing)\\s+(?:any\\s+)?(?:changes?|edits?|modifications?)|modif\\p{L}*|edit\\p{L}*|writ\\p{L}*|chang\\p{L}*|touch\\p{L}*|delet\\p{L}*|creat\\p{L}*|alter\\p{L}*|updat\\p{L}*|fix\\p{L}*|sav\\p{L}*)[^,.;]*",
 B+'(?:change|modify|edit|write|touch|delete|create|alter|update|make)\\s+(?:absolutely\\s+)?(?:nothing|no\\s+\\p{L}+)'+E, B+'no\\s+(?:file\\s+)?(?:changes?|edits?|modifications?|writes?|writing)'+E,B+'nothing\\s+(?:should|must|may|is to)\\s+(?:be\\s+)?\\p{L}+',B+'leave\\s+'+near+'(?:unchanged|untouched|as is)'+E,
 B+'(?:jangan|tanpa|tidak\\s+(?:usah|perlu|boleh)|dilarang|jgn|tak\\s+perlu)\\s+(?:ada\\s+(?:yang\\s+)?)?(?:di|me(?:ng|n|m|ny)?)?(?:ubah|rubah|tulis|nulis|edit|modifikasi|hapus|ganti|buat|tambah|sentuh|perubahan)\\p{L}*[^,.;]*',
 B+'(?:ver)?ändere?\\s+(?:(?:dabei|dort|bitte|daran|dabei bitte)\\s+)?(?:nichts|keine\\p{L}*)[^,.;]*',B+'(?:bearbeite|schreibe?|lösche|modifiziere|erstelle)\\s+(?:nichts|keine\\p{L}*)[^,.;]*',B+'(?:(?:ver)?ändere?|bearbeite|lösche|modifiziere)\\s+'+near+'nicht'+E,B+'(?:nichts|nicht|keine\\p{L}*(?:\\s+\\p{L}+)?|ohne)\\s+(?:'+near+')(?:zu\\s+)?(?:(?:ver)?änder\\p{L}*|bearbeite\\p{L}*|schreibe\\p{L}*|lösche\\p{L}*|modifizier\\p{L}*|erstell\\p{L}*)',B+'(?:keine|ohne)\\s+(?:Ver)?änderung\\p{L}*',
 B+"(?:ne\\s+|n['’])(?:rien\\s+|pas\\s+)?(?:modifi|chang|édit|touch|écri|supprim|cré|tou)\\p{L}*[^,.;]*",B+'sans\\s+(?:rien\\s+|aucune\\s+)?(?:modifi|chang|édit|touch|écri)\\p{L}*[^,.;]*',B+'aucune?\\s+(?:modification|changement)\\p{L}*',
 B+'(?:no|sin|não|nao|sem|non|senza)\\s+(?:(?:hacer|realizar|fazer|fare|se|lo|le|il|o|a|la|el)\\s+)?(?:nada\\s+|nessun\\p{L}*\\s+|ningún\\s+|qualquer\\s+)?(?:cambi|modifi|edit|escrib|escrev|toqu|toc|borr|elimin|cre|alter|mud|mex|apag|scriv|cancell)\\p{L}*[^,.;]*',
 B+'(?:wijzig|verander|bewerk|schrijf|verwijder)\\s+(?:er\\s+)?(?:niets|niks|geen\\p{L}*)[^,.;]*',B+'(?:wijzig|verander|bewerk)\\s+'+near+'niet'+E,B+'(?:niets|zonder|geen|niet)\\s+(?:'+near+')(?:te\\s+)?(?:wijzig|verander|bewerk|schrijv)\\p{L}*',
 B+'(?:ändra|ændr|endre|skriv|redigera|rediger)\\s+(?:'+near+')(?:ingenting|inget|intet|ingen\\p{L}*|ikke|inte)[^,.;]*',B+'(?:utan|uden|uten)\\s+(?:att|at|å)\\s+(?:ändr|ændr|endr|skriv|rediger)\\p{L}*[^,.;]*',B+'(?:ikke|inte)\\s+(?:endr|ændr|ändr|skriv|rediger|slet)\\p{L}*[^,.;]*',B+'(?:inga|ingen)\\s+(?:ändring|ændring|endring)\\p{L}*',
 B+'(?:nic\\s+)?nie\\s+(?:zmieniaj|modyfikuj|edytuj|usuwaj|pisz|twórz)\\p{L}*[^,.;]*',B+'bez\\s+(?:zmian|modyfikacj|zmieniani|edytowani|změn|úprav|zmien)\\p{L}*',B+'(?:nic\\s+)?ne(?:měň|upravuj|mazej|zapisuj|meň|vytvářej)\\p{L}*[^,.;]*',
 B+'nu\\s+(?:modific|schimb|edit|scri|șterg|crea)\\p{L}*[^,.;]*',B+'fără\\s+(?:să\\s+|a\\s+)?(?:modific|schimb)\\p{L}*',B+'(?:semmit\\s+)?ne\\s+(?:változtass|módosíts|írj|törölj|szerkessz)\\p{L}*[^,.;]*',B+'(?:módosítás|változtatás)\\s+nélkül',B+'älä\\s+(?:muuta|muokkaa|kirjoita|poista)\\p{L}*[^,.;]*',B+'muuttamatta',
 '(?:hiçbir\\s+şeyi?\\s+)?(?:değiştirme|düzenleme|yazma|silme)(?:yin|den)?'+E,B+'değişiklik\\s+yapma\\p{L}*',
 B+'(?:đừng|không(?:\\s+được)?|chớ)\\s+(?:thay đổi|sửa|chỉnh sửa|viết|xóa|xoá|tạo)[^,.;]*',
 B+'(?:ничего\\s+|ничто\\s+)?не\\s+(?:меня|измен|редактир|пиш|удал|трога|созда|правь)\\p{L}*[^,.;]*',B+'(?:без|никаких)\\s+(?:изменен|правок|редактирован|змін)\\p{L}*',B+'(?:нічого\\s+)?не\\s+(?:зміню|міня|редагу|пиши|видаля|чіпа)\\p{L}*[^,.;]*',
 B+'μην?\\s+(?:αλλάξ|τροποποι|γράψ|διαγράψ)\\p{L}*[^,.;]*',B+'χωρίς\\s+(?:αλλαγ|να)\\p{L}*[^,.;]*',
 B+'(?:لا|دون|بدون|من دون)\\s+(?:أن\\s+|أي\\s+|إجراء\\s+)?(?:ت?غي|ت?عدي?ل|ت?كتب|ت?حذف|تلمس)\\p{L}*[^,.;،]*',B+'(?:אל|בלי|ללא)\\s+(?:ל|ת)?(?:שנ|ערוך|כתוב|מחק|שינוי)\\p{L}*[^,.;]*',B+'(?:چیزی را\\s+|هیچ چیز را\\s+)?(?:تغییر نده|ویرایش نکن|ننویس|حذف نکن)',B+'بدون تغییر',
 '(?:कुछ\\s*(?:भी)?\\s*)?(?:मत|न|ना)\\s+(?:बदल|लिख|हटा|संपादित)\\p{L}*\\p{M}*',"(?:कुछ\\s*(?:भी)?\\s*)?(?:बदल|लिख|हटा)[\\p{L}\\p{M}]*\\s+मत",'बिना\\s+(?:कुछ\\s+)?बदल[\\p{L}\\p{M}]*','(?:কিছু(?:ই)?\\s*)?(?:পরিবর্তন|বদল)[\\p{L}\\p{M}]*\\s*(?:করবেন না|করো না|না)',
 '(?:何も|ファイルを)?(?:変更|編集|修正|書き込み?|削除|更新|作成)(?:は|を|も)?(?:しない|せず|なし|不要|禁止)(?:で|に)?','(?:何も)?(?:変えない|変えず|書かない|触らない)(?:で|に)?',
 '(?:아무것도\\s*)?(?:변경|수정|편집|삭제|작성|생성)(?:은|을|는|를)?\\s*(?:하지\\s*(?:마|말|않)|없이|금지)[\\p{L}]*','(?:아무것도\\s*)?(?:바꾸|고치|건드리)지\\s*(?:마|말|않)[\\p{L}]*',
 '(?:不要|别|別|不得|勿|请勿|請勿|无需|無需|不用|不能|不可|不|没有|無)(?:对|對)?(?:做|进行|進行|作|有)?(?:任何)?(?:文件|檔案)?(?:的)?(?:修改|更改|改动|改動|改变|變更|变更|编辑|編輯|写入|寫入|删除|刪除|更新|创建|創建|改)(?:任何)?(?:文件|檔案|内容|內容|东西|東西)?',
 '(?:ห้าม|อย่า|ไม่ต้อง|โดยไม่)\\s*(?:แก้ไข|เปลี่ยน|เขียน|ลบ|สร้าง)[\\p{L}\\p{M}]*',B+'huwag\\s+(?:\\p{L}+\\s+)?(?:baguhin|palitan|burahin|isulat)[^,.;]*',
].map(x=>new RegExp(x,'giu'));
const READ_ONLY=new RegExp(B+"(?:read[- ]?only|hanya\\s+baca|baca\\s+saja|nur\\s+lesen|nur\\s+lesend|schreibgeschützt|lecture\\s+seule|(?:solo|sólo|somente|apenas|só)\\s+(?:lectura|leitura|leer|ler)|sola\\s+lettura|alleen[- ]lezen|skrivskyddad|skrivebeskyttet|tylko\\s+(?:do\\s+)?odczyt\\p{L}*|(?:pouze|jen)\\s+(?:pro\\s+|na\\s+)?čtení|doar\\s+citire|csak\\s+olvas\\p{L}*|vain\\s+luku|salt\\s+okunur|chỉ\\s+đọc|только\\s+(?:для\\s+)?(?:чтени\\p{L}*|прочита\\p{L}*)|(?:лише|тільки)\\s+(?:для\\s+)?читання)"+E+'|للقراءة فقط|فقط خواندنی|לקריאה בלבד|केवल पढ़|読み取り専用|読むだけ|読み取りのみ|읽기\\s*전용|읽기만|只读|唯讀|只讀|仅读取|只看|อ่านอย่างเดียว','iu');
// Open questions stay chat; "can you read X?" is a request, not a question.
const ASKS=words(String.raw`
apa(?:kah)?|siapa|kenapa|mengapa|bagaimana|gimana|how|what|where|why|which|who|when|is|are|does|do i|should
wie|was|warum|wieso|weshalb|wo|welche[rsn]?|wer|wann|ist|sind
comment|pourquoi|quoi|quel(?:le)?s?|où|qui|quand|qu['’]est-ce|est-ce
cómo|como|qué|por qué|cuál|dónde|quién|cuándo|o que|por que|qual|onde|quem|quando
come|cosa|perché|quale|dove|chi|hoe|wat|waarom|welke|waar|wie|hur|vad|varför|hvordan|hvad|hvorfor|hva
jak|co|dlaczego|który|gdzie|proč|který|kde|cum|ce|de ce|unde|hogyan|mi|miért|miten|mikä|miksi
nasıl|ne|neden|niçin|hangi|nerede|tại sao|cái gì|là gì
как|что|почему|зачем|какой|какая|какие|где|кто|як|що|чому|πώς|τι|γιατί|كيف|ما|ماذا|لماذا|أين|איך|מה|למה|چگونه|چرا|چیست|paano|ano|bakit
`),ASKS_CJK=/^(?:なぜ|どう|何が|何を|どうして|왜|어떻게|무엇|뭐가|为什么|為什麼|怎么|怎麼|如何|什么是|什麼是|ทำไม|อย่างไร|क्या|क्यों|कैसे|কেন|কীভাবে)|(?:とは|って何|이란|뭐야|是什么|是什麼|คืออะไร|क्या है)[?？。!]*$/u;
const has=(a,b,t)=>a.test(t)||!!b&&b.test(t);
function withoutNegation(text){let out=String(text||'');for(const re of NEGATED)out=out.replace(re,' ');return {text:out,negated:out!==String(text||'')};}
const writes=text=>has(WRITE,WRITE_CJK,text);
const reads=text=>has(READ,READ_CJK,text)||has(SOFT,SOFT_CJK,text);
// "Nothing may change" in any known language, unless a positive write remains:
// "Add one line, do not change the rest" is still a write task.
function readOnlyAsked(text){
 const t=String(text||'');if(READ_ONLY.test(t))return true;
 const n=withoutNegation(t);return n.negated&&!writes(n.text);
}
// Real project entries named in the message. Never leaves the selected root.
function projectPaths(text,root,limit=5){
 if(!root)return [];
 const found=[],seen=new Set();
 for(const raw of String(text||'').slice(0,8000).split(/[\s"'`“”„«»‘’()\[\]{}<>,;:!?、。，；：！？「」『』（）]+/u)){
  const token=raw.replace(/^@/,'').replace(/^\.[\\/]/,'').replace(/[.\\/]+$/,'');
  if(token.length<2||token.length>240||seen.has(token)||/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)||path.isAbsolute(token)||token.split(/[\\/]/).includes('..'))continue;
  seen.add(token);if(seen.size>400)break;
  // A bare word such as "docs" or "test" is ordinary language; require a
  // separator or an extension before the disk is asked.
  if(!/[\\/]/.test(token)&&!/\.[\p{L}\p{N}]{1,10}$/u.test(token))continue;
  try{const full=path.resolve(root,token),rel=path.relative(root,full);if(!rel||rel.startsWith('..')||path.isAbsolute(rel))continue;fs.lstatSync(full);found.push(token);if(found.length>=limit)break;}catch{}
 }
 // CJK/Thai text is not separated by spaces: also test plain file-name runs.
 if(!found.length)for(const m of String(text||'').matchAll(/[A-Za-z0-9_@-][A-Za-z0-9_.@\\/-]*\.[A-Za-z0-9]{1,10}/g)){
  try{const full=path.resolve(root,m[0]),rel=path.relative(root,full);if(!rel||rel.startsWith('..')||path.isAbsolute(rel))continue;fs.lstatSync(full);found.push(m[0]);break;}catch{}
 }
 return found;
}
const plain=text=>String(text||'').replace(/^(?:\s*@[^\s@]+)+[\s:,-]*/u,'').trim();
const asks=text=>{const t=plain(text);const m=ASKS.exec(t);return !!(m&&m.index===0)||ASKS_CJK.test(t);};
// Returns the mode of a file task, or null for ordinary chat.
function detect(text,{root=null}={}){
 const t=String(text||'').trim();if(!t)return null;
 const existing=projectPaths(t,root),named=existing.length>0||FILE.test(t.replace(/https?:\/\/\S+/gi,' '));
 const n=withoutNegation(t),write=writes(n.text),question=asks(t);
 if(question&&(write||!existing.length))return null;
 const strong=has(READ,READ_CJK,n.text),any=strong||has(SOFT,SOFT_CJK,n.text);
 const work=named?(existing.length>0||write||any):has(NOUN,NOUN_CJK,t)&&(write||strong)&&!/[?？؟]\s*$/.test(t);
 if(!work)return null;
 return {mode:write&&!READ_ONLY.test(t)?'files':'read-only',existing};
}
// Image/video requests to the provider, in any known language.
const MEDIA=words(String.raw`
image|picture|photo|illustration|poster|video|animation|gambar|foto|ilustrasi|bild(?:er)?|grafik|affiche|imagen|ilustración|cartel|vídeo|imagem|ilustração|immagine|illustrazione|afbeelding|plaatje|billede|bilde|zdjęcie|obraz(?:ek)?|obrázek|imagine|kép|kuva|resim|görsel|hình ảnh|ảnh
изображени\p{L}*|картинк\p{L}*|фото|видео|відео|зображенн\p{L}*|εικόνα|صورة|فيديو|תמונה|סרטון|عکس|تصویر|ویدیو|larawan
`),MEDIA_CJK=parts(String.raw`画像|写真を|イラスト|動画|이미지|사진|그림|동영상|图片|圖片|照片|插画|插圖|视频|影片|รูปภาพ|วิดีโอ|चित्र|तस्वीर|वीडियो|ছবি`);
const MAKE=words(String.raw`
create|draw|render|generate|make|paint|erstelle?n?|zeichne?n?|generiere?n?|male|erzeuge?n?|crée|créer|créez|dessine[rz]?|génère[rz]?|crea|crear|dibuja[r]?|genera[r]?|crie|criar|desenhe|desenhar|gere|creare|disegna|maak|teken|genereer|skapa|rita|lav|tegn|lag|utwórz|stwórz|narysuj|wygeneruj|vytvoř|nakresli|creează|desenează|készíts|rajzolj|luo|piirrä|oluştur|çiz|tạo|vẽ
созда(?:й|йте|ть)|нарисуй\p{L}*|сгенерируй\p{L}*|сделай\p{L}*|створи\p{L}*|намалюй\p{L}*|δημιούργησε|ζωγράφισε|أنشئ|انشئ|ارسم|صור|צייר|بساز|بکش|gumawa|iguhit
`),MAKE_CJK=parts(String.raw`作成|作って|描いて|生成|만들|그려|创建|創建|制作|製作|画一|畫一|画个|画出|做一|สร้าง|วาด|बनाओ|बनाएँ|बनाएं|তৈরি|আঁক`);
function mediaAsked(text){const t=String(text||'').trim();if(!t||t.length>2000||FILE.test(t.replace(/\.(?:svg)\b/gi,''))||asks(t))return false;const n=withoutNegation(t).text;return has(MEDIA,MEDIA_CJK,n)&&has(MAKE,MAKE_CJK,n);}
module.exports={mediaAsked,detect,readOnlyAsked,withoutNegation,projectPaths,writes,reads,asks};
