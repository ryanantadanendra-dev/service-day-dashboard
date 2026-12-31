const { query, queryOne } = require("../db");
const { sendMail } = require("./mailer");

/** Stores one in-app notification. */
async function insertNotification({
  audience,
  targetUserId = null,
  actorUserId = null,
  icon = "fa-bell",
  title,
  message,
  isUrgent = false,
}) {
  await query(
    `insert into notifications (audience, target_user_id, actor_user_id, icon, title, message, is_urgent) values ($1, $2, $3, $4, $5, $6, $7)`,
    [audience, targetUserId, actorUserId, icon, title, message, isUrgent],
  );
}

/** Tells all admins (except the actor) what happened. Message = "<actor name> <action>". In-app only. */
async function notifyAdmins(actor, { icon, title, action }) {
  await insertNotification({
    audience: "admins",
    actorUserId: actor?.id ?? null,
    icon,
    title,
    message: `${actor?.name ?? "System"} ${action}`,
  });
}

/** In-app notification for every employee plus one e-mail (BCC) to all of them. */
async function notifyEmployees({ icon, title, message, isUrgent = false }) {
  await insertNotification({
    audience: "employees",
    icon,
    title,
    message,
    isUrgent,
  });
  const employees = await query(
    `select email from users where role = 'Employee'`,
  );
  if (employees.length)
    await sendMail({
      bcc: employees.map((employee) => employee.email),
      subject: (isUrgent ? "[URGENT] " : "") + title,
      text: message,
    });
}

/** In-app notification for one user plus an e-mail to that user. */
async function notifyUser(
  userId,
  { icon, title, message, isUrgent = false, sendEmail = true },
) {
  await insertNotification({
    audience: "user",
    targetUserId: userId,
    icon,
    title,
    message,
    isUrgent,
  });
  if (!sendEmail) return;
  const user = await queryOne("select email from users where id = $1", [
    userId,
  ]);
  if (user)
    await sendMail({
      to: user.email,
      subject: (isUrgent ? "[URGENT] " : "") + title,
      text: message,
    });
}

/** NGOs have no login: they receive an e-mail to their contact address, and a copy is kept in the outbox table. */
async function sendNgoMessage({ ngoId, kind, subject, body }) {
  const ngo = await queryOne(
    "select name, contact_person, contact_email from ngos where id = $1",
    [ngoId],
  );
  if (!ngo) return;
  const mailResult = ngo.contactEmail
    ? await sendMail({
        to: ngo.contactEmail,
        subject,
        text: `Dear ${ngo.contactPerson || ngo.name},\n\n${body}`,
      })
    : { status: "skipped" };
  await query(
    `insert into ngo_messages (ngo_id, recipient_name, recipient_email, kind, subject, body, email_status, email_error) values ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      ngoId,
      ngo.contactPerson,
      ngo.contactEmail,
      kind,
      subject,
      body,
      mailResult.status,
      mailResult.error ?? null,
    ],
  );
}

module.exports = { notifyAdmins, notifyEmployees, notifyUser, sendNgoMessage };
