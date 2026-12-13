# บันทึกบริบทโครงการ

เอกสารนี้เป็นบันทึกส่งต่องานเพื่อให้กลับมาทำต่อได้โดยไม่ต้องเดารายละเอียดจากบทสนทนา แยกสิ่งที่ยืนยันแล้วออกจากข้อเสนอ และไม่เก็บรหัสผ่าน, API key หรือ private key

## ไฟล์ที่มีใน PR

- `index.html` — หน้าเว็บไซต์ภาษาไทย พร้อม Google Analytics 4 tag (`G-5JCTY3NQL1`); ตรวจข้อกำหนดความเป็นส่วนตัวและความยินยอมก่อนใช้งานจริง
- `.vscode/mcp.json` — ตั้งค่า Hugging Face MCP แบบ HTTP ที่ `https://huggingface.co/mcp?login`; การเข้าสู่ระบบทำผ่าน flow ของบริการ
- `CERTIFICATE-REVIEW.md` — สรุปผลตรวจ X.509 certificate ที่ส่งมาและข้อจำกัดในการยืนยันตัวตน

## สถาปัตยกรรมที่คุยกัน

### Stripe Connect ไป Dataverse

**แบบที่เสนอ:** Stripe webhook → AWS Lambda/Powertools → ตรวจลายเซ็น → idempotency ด้วย DynamoDB → ประมวลผล `account.updated` และ `person.updated` → Power Automate HTTP trigger → Dataverse (`crxx_stripeconnectedaccount`, `crxx_stripeperson`)

**ข้อกำหนดก่อนใช้งานจริง:**

- ตรวจลายเซ็นจาก raw request body ก่อนเชื่อถือ event
- ใช้คิวที่ทนทานและตอบ `2xx` หลังรับ event ลงคิวสำเร็จ; หลีกเลี่ยงการเริ่ม thread แล้วตอบสำเร็จทันที
- รองรับ event ซ้ำ/ผิดลำดับ, retry และ dead-letter; ทำ upsert แบบ idempotent ใน Dataverse ด้วย
- จำกัดข้อมูล KYC ที่ส่งต่อและไม่บันทึก PII หรือ credentials ใน logs/traces
- ป้องกัน Power Automate HTTP trigger ด้วยการยืนยันตัวตนที่เหมาะสม

### AI และ MCP

**แนวทางที่เสนอ:** Agent เรียก MCP Gateway → IAM และ permission policies → connectors ไป Zoho CRM/Dynamics 365 ทุกการอ่านและเขียนต้องผ่าน gateway; ใช้สิทธิ์ขั้นต่ำ, เก็บ secrets ฝั่ง server, บันทึก audit และบังคับ human approval สำหรับการเขียนที่มีผลกระทบ

แนวทางนี้เป็นข้อเสนอจากการทบทวน ไม่ได้ยืนยันว่าระบบดังกล่าวถูกติดตั้งแล้ว

## งานที่ยังค้าง

1. **World Bank MCP:** ยังไม่มี HTTPS MCP endpoint ที่ใช้ได้ ข้อความ identifier ที่ส่งมาก่อนหน้าไม่ใช่ endpoint อย่าเพิ่มลง config จนกว่าจะได้ URL และวิธี auth จากผู้ให้บริการ
2. **วิดีโอ Google Flow:** เปิดลิงก์จากเซสชันนี้ไม่ได้ จึงยังไม่มีข้อมูลจากวิดีโอในเอกสารนี้ เพิ่มเฉพาะเมื่อมี transcript/สรุปหรือ URL ที่เข้าถึงได้
3. **ใบรับรอง:** รายละเอียดและข้อจำกัดอยู่ใน `CERTIFICATE-REVIEW.md`; ใบรับรองนั้นยังใช้ยืนยันตัวบุคคลหรือ hostname ไม่ได้

## เช็กลิสต์เมื่อกลับมาทำงาน

1. อ่านบันทึกนี้และตรวจสถานะ PR/ไฟล์ปัจจุบันก่อนแก้ไข
2. แยกข้อมูลที่ผู้ใช้ยืนยันแล้วออกจากข้อเสนอ ห้ามเติม endpoint, auth method หรือการตั้งค่าที่ไม่ได้รับมา
3. อย่าใส่ API keys, passwords, private keys, webhook signing secrets หรือข้อมูลส่วนบุคคลลง Git
4. ตรวจ JSON/เอกสารที่แก้ และทบทวนผลกระทบก่อน push
