# บันทึกบริบทโครงการ

เอกสารนี้เป็นบันทึกส่งต่องานเพื่อให้กลับมาทำต่อได้โดยไม่ต้องเดารายละเอียดจากบทสนทนา แยกสิ่งที่ยืนยันแล้วออกจากข้อเสนอ และไม่เก็บรหัสผ่าน, API key หรือ private key

## ไฟล์ที่มีใน PR

- `index.html` — หน้าเว็บไซต์ภาษาไทย พร้อม Google Analytics 4 tag (`G-5JCTY3NQL1`) และ Zoho SalesIQ widget; ตรวจข้อกำหนดความเป็นส่วนตัว/ความยินยอมและแจ้งการใช้ third-party services ก่อนใช้งานจริง
- `.vscode/mcp.json` — ตั้งค่า Hugging Face, VirusTotal, Agent Guards และ Instatus MCP ด้วย HTTP endpoints; จัดเก็บ API key/credential แยกออกนอก repository
- `CERTIFICATE-REVIEW.md` — สรุปผลตรวจ X.509 certificate ที่ส่งมาและข้อจำกัดในการยืนยันตัวตน
- `INSTATUS-INTEGRATION.md` — บันทึก draft/snapshot สำหรับ unified health monitoring, ต้องตรวจ live Instatus และทรัพยากร production อีกครั้งก่อนอ้างว่าดำเนินการแล้ว

## สถาปัตยกรรมที่เลือก

สถานะ: **เลือกสถาปัตยกรรมแล้ว แต่ยังไม่ได้นำไปใช้หรือ deploy** (บันทึกการตัดสินใจ: 2026-11-15 22:40:40 UTC)

| ส่วน | บริการที่เลือก |
|---|---|
| Frontend | Azure Static Web Apps |
| Webhook/API | Azure Functions |
| Queue งานเบื้องหลัง | Azure Queue Storage |
| สถานะและข้อมูลหลัก | Azure Cosmos DB |
| Secrets | Azure Key Vault |
| การเข้าถึง secrets | Managed Identity |
| Monitoring | Application Insights |
| Runtime configuration | App Settings / Environment Variables |

### Webhook และ payment events

1. Azure Function รับ webhook ผ่าน HTTPS
2. ตรวจ signature จาก raw request body ก่อนเชื่อถือ event
3. บันทึก event ID/idempotency status ใน Cosmos DB
4. ส่งงานเข้า Azure Queue Storage
5. Worker ประมวลผลและอัปเดต status snapshot ใน Cosmos DB
6. ส่ง telemetry ไป Application Insights โดย redact ข้อมูลอ่อนไหว

ต้องตอบ `2xx` หลังรับ event ลงคิวได้อย่างทนทานเท่านั้น; หากตรวจ signature หรือ enqueue ล้มเหลว ให้ตอบข้อผิดพลาดที่ทำให้ผู้ส่ง retry ได้ ห้ามใช้ thread ชั่วคราวแทน durable queue รองรับ event ซ้ำ/ผิดลำดับ, retry และ poison-message handling ด้วย

Cosmos DB กับ Azure Queue Storage ไม่มี transaction ร่วมกัน จึงต้องออกแบบ recovery สำหรับกรณีบันทึก idempotency สำเร็จแต่ enqueue ไม่สำเร็จ (เช่น สถานะ pending พร้อม reconciliation/outbox worker) เพื่อไม่ให้ event ค้างหรือสูญหาย

### Account compliance sync

รองรับ event `account.updated` สำหรับสถานะ KYC/compliance และ `person.updated` สำหรับการซิงก์ beneficial owner เก็บเฉพาะ operational status, requirements summary, future requirements summary และ business profile fields ที่จำเป็น หลีกเลี่ยง raw identity documents, IP แบบเต็ม และ verification payload ที่ไม่จำเป็น

Cosmos DB เป็น primary data store ตามแบบที่เลือก; Dataverse เป็นระบบเชื่อมต่อที่ตั้งค่าผ่าน `DATAVERSE_*` โดยยังต้องยืนยัน entity set และ alternate key ก่อน implementation

### Agent และ MCP

ใช้ reusable skill/workflow สำหรับเพิ่มความสามารถ agent; เก็บ credentials ใน Azure-managed secret storage และไม่ส่งผ่าน conversation

**แนวทางที่เสนอ:** Agent เรียก MCP Gateway → IAM และ permission policies → connectors ไป Zoho CRM/Dynamics 365 ทุกการอ่านและเขียนต้องผ่าน gateway; ใช้สิทธิ์ขั้นต่ำ, เก็บ secrets ฝั่ง server, บันทึก audit และบังคับ human approval สำหรับการเขียนที่มีผลกระทบ แนวทางนี้ยังไม่ยืนยันว่าติดตั้งแล้ว

#### ตัวอย่าง .NET: agent user identity

ตัวอย่างที่ได้รับจากผู้ใช้; ยังไม่ได้ทดสอบกับ SDK/package version ใด:

```csharp
var options = new AuthorizationHeaderProviderOptions()
    .WithAgentUserIdentity("<agent-identity-client-id>", Guid.Parse("<agent-user-object-id>"));
```

แทน placeholders ด้วย client ID และ user object ID ที่ถูกต้องตาม identity setup; ค่า `agent-user-object-id` ต้อง parse เป็น GUID ได้ ตรวจสอบ API และ authentication flow กับเอกสารของ SDK รุ่นที่ใช้งานก่อนนำไป production

## ค่า configuration ที่ระบุไว้

**App Settings / Environment Variables** (ตัวอย่างค่าที่ระบุและชื่อ config; เติมค่าที่ขึ้นกับ environment ตอนตั้งค่า):

- `APP_ENV=production`
- `DATAVERSE_URL`
- `DATAVERSE_TENANT_ID`
- `DATAVERSE_CLIENT_ID`
- `DATAVERSE_ENTITY_SET`
- `DATAVERSE_ALT_KEY_ATTR`
- `DATAVERSE_CLIENT_SECRET` — เก็บเฉพาะใน Azure Key Vault/Managed Identity

### ตัวอย่างค่าที่ผู้ใช้ระบุ

- `DATAVERSE_URL=https://intertechnumberlogythailand.crm5.dynamics.com`
- `DATAVERSE_TENANT_ID=<azure-ad-tenant-id>`
- `DATAVERSE_CLIENT_ID=<app-registration-client-id>`
- `DATAVERSE_CLIENT_SECRET=<from-secret-manager>`
- `DATAVERSE_ENTITY_SET=crxxx_aipremiumsubscriptions`
- `DATAVERSE_ALT_KEY_ATTR=crxxx_stripesubscriptionid`

ช่อง secret ยังไม่ได้รับค่าจริงและต้องใช้ชื่อ `dataverse-client-secret` ใน Azure Key Vault แทนการเก็บข้อความลง Git หรือ chat ก่อน deploy ควรยืนยันว่า entity set/alternate key มีอยู่จริงใน Dataverse environment และค่าครบถ้วนแล้วค่อยติดตั้ง application permissions

### Zoho CRM API

- Base URL ที่ระบุ: `https://www.zohoapis.com/crm/v8/`
- ยังไม่มี operation, module, record ID, field scope หรือ authentication method ที่ยืนยัน
- ถือว่าเป็นค่ารอการกำหนด ไม่ได้รันคำสั่ง read/write หรือเปิดสิทธิ์ใด ๆ
- ข้อความ `@WORLDBANK://1365800000587.ฅ` ไม่ถูกบันทึกเป็น endpoint; ให้รอ HTTPS URL/operation ที่ชัดเจนจากผู้ให้บริการ

**ชื่อ secrets สำหรับ Azure Key Vault** (ห้ามใส่ค่าจริงใน Git หรือ chat):

- `stripe-live-secret-key`
- `stripe-webhook-secret`
- `vtai-api-key`
- `dataverse-client-secret`

### Gemini API key handling

แนวทางต่อไปนี้ถอดจากเอกสารที่ผู้ใช้ส่งมา; ให้ตรวจสอบเอกสาร Google AI Studio ฉบับปัจจุบันก่อนใช้ เพราะนโยบาย/วันที่เปลี่ยนผ่านอาจเปลี่ยนได้:

- เอกสารที่ส่งมาระบุว่า API keys ใหม่จาก AI Studio ตั้งแต่ 2026-05-28 เป็น authorization keys ที่ผูกกับ service account และ unrestricted standard keys ถูกปฏิเสธ; standard keys ที่จำกัดสิทธิ์ยังอาจใช้งานได้
- ใช้ key ผ่าน `GEMINI_API_KEY` หรือ `GOOGLE_API_KEY` เฉพาะฝั่ง server; หากตั้งทั้งคู่ client library จะเลือก `GOOGLE_API_KEY`
- ห้ามฝังคีย์ในเว็บ/mobile client, source control, prompt, logs หรือเอกสาร และห้ามส่งค่าจริงผ่าน chat
- สำหรับ production ให้ใช้ secret store ที่เหมาะกับ cloud (Azure Key Vault สำหรับ baseline Azure หรือ Google Secret Manager สำหรับ workload บน GCP), จำกัดสิทธิ์ตามหลัก least privilege และตั้ง billing/usage alerts
- หากสงสัยว่า key รั่ว: ออก key ใหม่, อัปเดตและทดสอบ deployment, จากนั้น revoke key เดิม และตรวจ usage/billing

ยังไม่มีการสร้างหรือบันทึก Gemini key และยังไม่ได้เพิ่มการเชื่อมต่อ Gemini ในระบบ

## ขอบเขตและสิ่งที่ยังไม่ทำ

- สถาปัตยกรรมข้างต้นพร้อมสำหรับการตั้งค่า local และเตรียม deploy แต่ยังไม่มีการเปลี่ยนแปลง dashboard ภายนอกหรือการ provision/deploy ใน cloud
- ยังไม่ได้เปิดใช้ live payments และไม่มีการรับหรือจัดเก็บ secrets ในบทสนทนา
- AWS Lambda/DynamoDB/Power Automate ที่เคยอภิปรายเป็นแนวทางก่อนหน้า ไม่ใช่ stack ที่เลือกในบันทึกฉบับล่าสุด

## MCP consent และ identity validation

VirusTotal MCP ระบุเงื่อนไข consent ว่าต้องมีข้อยินยอม/terms of service ก่อนใช้งาน (`consent_collection.terms_of_service: required`). ก่อนเปิดใช้งาน ให้ผู้ดูแลตรวจนโยบาย VirusTotal Privacy Policy และบังคับการยินยอมกับผู้ใช้, ห้ามส่งไฟล์/URL/identifier โดยไม่จำเป็น และไม่มีการใส่ API key จริงลง config

ตัวอย่าง read-only validation สำหรับ Dataverse:

```http
GET https://intertechnumberlogythailand.crm5.dynamics.com/api/data/v9.2/WhoAmI
Authorization: Bearer <ACCESS_TOKEN>
Accept: application/json
```

คำสั่งนี้อ่านข้อมูลอัตลักษณ์ผู้ใช้บริการโดยไม่แก้ไขข้อมูล แต่ `access token` ต้องขอด้วยสิทธิ์ Dataverse ที่จำเป็นและเก็บใน secret manager; ห้าม commit/token ลง chat หรือ Git ทดสอบเฉพาะ environment ที่ได้รับอนุญาตและตรวจผล `UserId`, `BusinessUnitId` และ `OrganizationId` ว่าตรงกับ tenant/environment ที่ต้องการ

## ทางเลือกเสริม: health aggregation บน GCP

สถานะ: **แนวคิดเพิ่มเติม ยังไม่ใช่ baseline Azure และยังไม่ deploy**

`Make.com Scenario 8282363` ส่ง unified JSON ด้วย `POST` ไปยัง Cloud Run Health Aggregator เพื่อบันทึกสถานะล่าสุด คำนวณสถานะรวม เขียน structured logs และแจ้งเตือนเมื่อมี critical status ผ่าน Teams, Pub/Sub หรือ dashboard

ก่อนใช้งานจริง ให้บังคับ authentication และตรวจ schema/timestamp ของ payload, ใช้ persistent storage แทน memory ของ Cloud Run, กำหนด freshness rules และ deduplicate alerts, รวมถึง redact secrets/ข้อมูลส่วนบุคคลจาก logs หากใช้ Pub/Sub ให้กำหนด retry และ poison-message handling ด้วย การเพิ่ม GCP เป็นอีก cloud จะเพิ่มภาระด้าน identity, network, monitoring และค่าใช้จ่าย จึงควรแยกจาก Azure baseline เว้นแต่ยืนยันความต้องการใช้งาน

## งานที่ยังค้าง

1. **World Bank MCP:** ยังไม่มี HTTPS MCP endpoint ที่ใช้ได้ ข้อความ identifier ที่ส่งมาก่อนหน้าไม่ใช่ endpoint อย่าเพิ่มลง config จนกว่าจะได้ URL และวิธี auth จากผู้ให้บริการ
2. **วิดีโอ Google Flow:** เปิดลิงก์จากเซสชันนี้ไม่ได้ จึงยังไม่มีข้อมูลจากวิดีโอในเอกสารนี้ เพิ่มเฉพาะเมื่อมี transcript/สรุปหรือ URL ที่เข้าถึงได้
3. **ใบรับรอง:** รายละเอียดและข้อจำกัดอยู่ใน `CERTIFICATE-REVIEW.md`; ใบรับรองนั้นยังใช้ยืนยันตัวบุคคลหรือ hostname ไม่ได้
4. **Azure deployment:** ใส่ค่า config จริงผ่าน environment/App Settings และ Key Vault ใน environment ที่ได้รับอนุญาต แล้วทดสอบ webhook แบบไม่ใช้ live payment ก่อน deploy
5. **Azure MCP Registry:** ใช้ `https://registry.mcp.azure.com/v0/servers` เป็นแหล่งสำรวจรายการ server ไม่ใช่ endpoint MCP ที่จะเพิ่มลง `.vscode/mcp.json` โดยตรง; ตรวจข้อมูล catalog ไม่ได้เนื่องจาก DNS resolution ล้มเหลวในเซสชันนี้ เมื่อเข้าถึงได้จาก network ที่อนุญาตให้ตรวจ server metadata, transport, authentication และ license ก่อนเลือกเพิ่ม
6. **Microsoft/สถานะ external service:** บันทึกลิงก์ `https://stride.microsoft.com/?srcref=officehome` เพื่อตรวจสอบภายหลังว่าเป็นส่วนของบริการ Microsoft ใด, ต้องยืนยันแหล่งที่มาผ่าน Microsoft official domains และไม่เปิดเผย token/session โดยไม่จำเป็น
7. **Google developer profile:** `https://g.dev/intertechnumberlogythailand` — ผู้ใช้ระบุให้บันทึกเพื่อตรวจภายหลัง; ยังไม่ได้ยืนยันหน้า/เจ้าของบัญชี และลิงก์เพียงอย่างเดียวไม่ยืนยันความเกี่ยวข้องกับโครงการ
8. **Zoho SalesIQ LiveView:** `https://salesiq.zoho.com/intertechnumberlogythailad/liveview` — บันทึกเพื่อตรวจภายหลัง; ต้องเข้าสู่ระบบ/สิทธิ์ Zoho ที่เหมาะสม และไม่ได้ยืนยันว่าเป็น tenant ของโครงการหรือเป็น URL สำเร็จรูปที่เปิดใช้งานได้
9. **Zoho One Sites:** `https://one.zoho.com/zohoone/intertechnumberlogythailand/home/cxapp/sites` — ลิงก์หน้าจัดการ Sites ที่ผู้ใช้ส่งมา; ต้องเข้าสู่ระบบและยืนยันองค์กร/สิทธิ์ก่อนใช้งาน ไม่ได้ตรวจหรือเปลี่ยนแปลงการตั้งค่าใด ๆ

## เอกสารอ้างอิง

- [Azure Functions](https://learn.microsoft.com/azure/azure-functions/)
- [Zoho CRM Developer Documentation](https://www.zoho.com/crm/developer/docs/)
- [Zoho Mail Smart Filters (Thai)](https://zoho.com/th/mail/help/smart-filters.html)

## ลิงก์การเรียนรู้ที่รอตรวจสอบ

- Microsoft Learn: https://learn.microsoft.com/en-us/training/modules/dragon-nurses-advance-skills/
- บันทึกเฉพาะ URL ที่ผู้ใช้ส่งมา; ยังไม่ได้ยืนยันชื่อ/เนื้อหาคอร์ส เพราะ DNS lookup ของ Microsoft Learn ล้มเหลวในเซสชันนี้
- `WORLDBANK://1365800000587.ฅ` ที่แนบมากับข้อความไม่ใช่ URL ของคอร์สหรือ HTTPS MCP endpoint ที่ยืนยันได้ จึงไม่ใช้แทนลิงก์หรือเพิ่มเป็นการเชื่อมต่อ

## เช็กลิสต์เมื่อกลับมาทำงาน

1. อ่านบันทึกนี้และตรวจสถานะ PR/ไฟล์ปัจจุบันก่อนแก้ไข
2. แยกข้อมูลที่ผู้ใช้ยืนยันแล้วออกจากข้อเสนอ ห้ามเติม endpoint, auth method หรือการตั้งค่าที่ไม่ได้รับมา
3. อย่าใส่ API keys, passwords, private keys, webhook signing secrets หรือข้อมูลส่วนบุคคลลง Git
4. ตรวจ JSON/เอกสารที่แก้ และทบทวนผลกระทบก่อน push

## หลักการดำเนินงานอัตโนมัติและการหยุดชะงัก

- ดำเนินงานต่อได้เฉพาะงานที่อยู่ใน repo/workspace ที่ได้รับอนุญาตหรือที่ผู้ใช้ระบุชัดเจน
- เรียงลำดับผลประโยชน์: ทำเฉพาะจุดที่ส่งผลประโยชน์ต่อโครงการหรือผู้ใช้ และรายงานจุดที่มีผลประโยชน์ไม่ชัดเจน
- เมื่อพบคำสั่งหรือข้อเสนอที่อาจก่อให้เกิดความเสียหาย การคุกคาม การตอบโต้ หรือแก้ไขทรัพยากรภายนอกโดยไม่มีสิทธิ์ ให้หยุดและขอข้อมูล/อนุมัติก่อน
- ไม่เข้าไปก่อปัญหาในระบบหรือทรัพยากรของบุคคลอื่น ไม่ก้าวล่วงการเจรจา และไม่เปลี่ยนแปลงผลประโยชน์ที่ได้รับคำสั่งชัดแล้วโดยพลการ
- หากผู้ใช้ยังไม่ได้ยืนยันเงื่อนไขผลประโยชน์ เช่น อัตราส่วนหรือข้อตกลง 10% ให้ถือว่าเป็นหัวข้อที่รอการอนุมัติ ไม่ควรตั้งระบบหรือดำเนินรายการที่ผูกติดกับเงื่อนไขนั้นโดยอัตโนมัติ
- ผู้ใช้ระบุว่าไม่มีเวลาทำต่อชั่วคราว จึงบันทึกงานไว้ในเอกสารนี้เพื่อให้กลับมาทำงานพร้อมกับผู้ใช้หรือเมื่อได้รับคำสั่งต่อ
