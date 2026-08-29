# Thai Piano Web

เว็บเปียโนภาษาไทยแบบ Static Website ไม่ต้องใช้ฐานข้อมูล

## ฟีเจอร์
- เปียโน C2–B6
- ชื่อโน้ต ภาษาไทย / English / ไทย+English
- รองรับเมาส์, Touch และคีย์บอร์ด
- Sustain
- เปลี่ยนรูปแบบเสียง
- ปรับ Volume
- เปลี่ยน Octave ของคีย์บอร์ด
- Metronome 40–240 BPM
- โหมดฝึกเพลงจากโน้ตภาษาไทยหรืออังกฤษ
- บันทึกและเล่นย้อนลำดับโน้ต
- Responsive สำหรับมือถือ
- ป้องกัน double-tap/pinch zoom ขณะเล่นบนคีย์เปียโน
- ระบบป้องกัน Sustain/เสียงค้างเมื่อสลับแอปหรือ browser เสีย focus
- Dark mode

## วิธีเปิด
เปิดไฟล์ `index.html` ได้เลย

หรือใช้ VS Code + Live Server

## วิธี Deploy บน Vercel
1. สร้าง GitHub repository
2. อัปโหลดไฟล์ `index.html`, `style.css`, `app.js`
3. เข้า Vercel
4. Import GitHub repository
5. Framework Preset เลือก `Other`
6. Build Command ปล่อยว่าง
7. Output Directory ปล่อยว่าง
8. Deploy

## คีย์บอร์ด
A W S E D F T G Y H U J K

เริ่มต้นที่ C4 และเปลี่ยน Octave ได้จากหน้าเว็บ

Space = Sustain

## ตัวอย่างโหมดฝึกเพลง
โด4 โด4 ซอล4 ซอล4 ลา4 ลา4 ซอล4

หรือ

C4 C4 G4 G4 A4 A4 G4


## การปรับเสียงเวอร์ชัน Longer Note
- แตะคีย์สั้น ๆ แล้วเสียงจะไม่ดับทันที
- ตั้งเวลาขั้นต่ำไว้ประมาณ 0.48 วินาที ก่อนเริ่มค่อย ๆ เบาลง
- หางเสียงใช้เวลาประมาณ 0.68 วินาที
- หากกดค้าง เสียงยังคงยาวตามเวลาที่กด
- ระบบ cleanup/panic ยังคงหยุดเสียงทันทีเมื่อสลับแท็บหรือเสียโฟกัส เพื่อป้องกันเสียง/Sustain ค้าง
