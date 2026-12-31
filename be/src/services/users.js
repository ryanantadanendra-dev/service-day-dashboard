const { query, queryOne } = require("../db");

/** User with department name and volunteer hours (= duration of the activities the user actually attended). */
const USER_SELECT = `
  select u.id, u.name, u.email, u.role, u.department_id, d.name as department_name, u.position, u.phone, u.created_at,
         coalesce((select sum(a.duration_hours) from registrations r join activities a on a.id = r.activity_id where r.user_id = u.id and r.status = 'Attended'), 0) as volunteer_hours
  from users u left join departments d on d.id = u.department_id`;

const fetchUsers = () => query(`${USER_SELECT} order by u.name`);
const fetchUser = (id) => queryOne(`${USER_SELECT} where u.id = $1`, [id]);

/** Super Admin manages Admin and Employee accounts; Admin manages Employee accounts only. Super Admins are never editable here. */
const canManageUser = (actor, targetRole) =>
  actor.role === "Super Admin"
    ? targetRole !== "Super Admin"
    : targetRole === "Employee";

/** Roles the actor may assign: Super Admin any role, Admin only Employee. */
const assignableRoles = (actor) =>
  actor.role === "Super Admin"
    ? ["Employee", "Admin", "Super Admin"]
    : ["Employee"];

module.exports = { fetchUsers, fetchUser, canManageUser, assignableRoles };
