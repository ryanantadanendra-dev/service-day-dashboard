const express = require("express");
const { query, queryOne } = require("../db");
const {
  asyncHandler,
  requireFields,
  HttpError,
  backgroundAll,
} = require("../http");
const { authenticate, requireAdmin } = require("../auth");
const { notifyAdmins } = require("../services/notifications");

/**
 * Builds the CRUD router for a lookup table (departments, categories).
 * Reading is open to every logged-in user; changes are admin only. An item that is still used cannot be deleted.
 */
function createLookupRouter({ table, label, extraField, usage }) {
  const router = express.Router();
  const fields = ["name", ...(extraField ? [extraField] : [])];
  router.use(authenticate);

  router.get(
    "/",
    asyncHandler(async (request, response) =>
      response.json(await query(`select * from ${table} order by name`)),
    ),
  );

  router.post(
    "/",
    requireAdmin,
    asyncHandler(async (request, response) => {
      requireFields(request.body, fields);
      const [created] = await query(
        `insert into ${table} (${fields.join(", ")}) values (${fields.map((_, index) => "$" + (index + 1)).join(", ")}) returning *`,
        fields.map((field) => String(request.body[field]).trim()),
      );
      backgroundAll([
        notifyAdmins(request.user, {
          icon: "fa-sitemap",
          title: `${label} added`,
          action: `added ${label.toLowerCase()} "${created.name}".`,
        }),
      ]);
      response.status(201).json(created);
    }),
  );

  router.put(
    "/:id",
    requireAdmin,
    asyncHandler(async (request, response) => {
      requireFields(request.body, fields);
      const updated = await queryOne(
        `update ${table} set ${fields.map((field, index) => `${field} = $${index + 1}`).join(", ")} where id = $${fields.length + 1} returning *`,
        [
          ...fields.map((field) => String(request.body[field]).trim()),
          request.params.id,
        ],
      );
      if (!updated) throw new HttpError(404, `${label} not found`);
      response.json(updated);
    }),
  );

  router.delete(
    "/:id",
    requireAdmin,
    asyncHandler(async (request, response) => {
      const { total } = await queryOne(
        `select count(*)::int as total from ${usage.table} where ${usage.column} = $1`,
        [request.params.id],
      );
      if (total)
        throw new HttpError(
          409,
          `This ${label.toLowerCase()} is still used by ${total} ${usage.noun} and cannot be deleted`,
        );
      await query(`delete from ${table} where id = $1`, [request.params.id]);
      response.status(204).end();
    }),
  );
  return router;
}

module.exports = {
  departments: createLookupRouter({
    table: "departments",
    label: "Department",
    usage: { table: "users", column: "department_id", noun: "user(s)" },
  }),
  categories: createLookupRouter({
    table: "categories",
    label: "Category",
    extraField: "icon",
    usage: {
      table: "activities",
      column: "category_id",
      noun: "activity(ies)",
    },
  }),
};
