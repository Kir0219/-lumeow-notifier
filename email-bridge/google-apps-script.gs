/**
 * lumeow 提醒工具 - 免费个人邮件发信桥（Google Apps Script）
 *
 * 使用方法：
 * 1. 打开 https://script.google.com/ 新建项目，粘贴本文件全部代码。
 * 2. 将下方的 TO_EMAIL 改成你的收件邮箱，将 SECRET 改成你自定义的暗号。
 * 3. 点击右上角「部署 -> 新建部署 -> 网页应用」，执行身份选「我」，谁可以访问选「所有人」。
 * 4. 复制生成的 https://script.google.com/macros/s/.../exec 链接，填入插件或 GitHub Secrets。
 */

const TO_EMAIL = "your-email@gmail.com";
const SECRET = "change-this-to-your-own-secret";

function doPost(e) {
  const data = JSON.parse((e && e.postData && e.postData.contents) || "{}");
  if (data.secret !== SECRET) {
    return ContentService.createTextOutput("Forbidden");
  }

  MailApp.sendEmail({
    to: TO_EMAIL,
    subject: data.subject || "[lumeow 提醒] 收到新消息",
    body: data.body || ""
  });

  return ContentService.createTextOutput("OK");
}
