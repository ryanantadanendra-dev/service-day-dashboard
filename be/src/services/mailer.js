const nodemailer = require("nodemailer");

const isConfigured = Boolean(
  process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS,
);
const transporter = isConfigured
  ? nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT) || 465,
      secure: (Number(process.env.SMTP_PORT) || 465) === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    })
  : null;

const escapeHtml = (text) =>
  String(text).replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        character
      ],
  );

/**
 * Sends an e-mail with Nodemailer. Never throws: the result tells the caller what happened.
 * Without SMTP settings the message is only logged (status "skipped"), so development works offline.
 * @returns {Promise<{status: 'sent'|'failed'|'skipped', error?: string}>}
 */
async function sendMail({ to, bcc, subject, text }) {
  if (!transporter) {
    console.log(
      `[mail skipped: SMTP not configured] to=${to ?? "(bcc)"} subject="${subject}"`,
    );
    return { status: "skipped" };
  }
  try {
    await transporter.sendMail({
      from: process.env.MAIL_FROM || process.env.SMTP_USER,
      to,
      bcc,
      subject,
      text,
      html: `<div style="font-family:Arial,sans-serif;max-width:560px"><h2 style="color:#F15419">${escapeHtml(subject)}</h2><p style="white-space:pre-line">${escapeHtml(text)}</p><hr><small>Service Day Dashboard</small></div>`,
    });
    return { status: "sent" };
  } catch (error) {
    console.error("[mail failed]", error.message);
    return { status: "failed", error: error.message };
  }
}

module.exports = { sendMail, isMailConfigured: isConfigured };
