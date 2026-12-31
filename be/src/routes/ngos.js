const router = require("express").Router();
const { query, queryOne } = require("../db");
const {
  asyncHandler,
  requireFields,
  HttpError,
  backgroundAll,
} = require("../http");
const { authenticate, requireAdmin } = require("../auth");
const { notifyAdmins } = require("../services/notifications");

router.use(authenticate, requireAdmin);

const NGO_FIELDS = [
  "name",
  "description",
  "focusArea",
  "contactPerson",
  "contactEmail",
  "contactPhone",
  "address",
];
const ngoValues = (body) => [
  ...NGO_FIELDS.map((field) => String(body[field] ?? "").trim()),
  body.isActive !== false,
];

router.get(
  "/",
  asyncHandler(async (request, response) =>
    response.json(
      await query(
        `select n.*, (select count(*)::int from activities a where a.ngo_id = n.id) as activity_count from ngos n order by n.name`,
      ),
    ),
  ),
);

router.post(
  "/",
  asyncHandler(async (request, response) => {
    requireFields(request.body, ["name"]);
    const [created] = await query(
      `insert into ngos (name, description, focus_area, contact_person, contact_email, contact_phone, address, is_active) values ($1, $2, $3, $4, $5, $6, $7, $8) returning *`,
      ngoValues(request.body),
    );
    backgroundAll([
      notifyAdmins(request.user, {
        icon: "fa-building-ngo",
        title: "NGO added",
        action: `added NGO "${created.name}".`,
      }),
    ]);
    response.status(201).json(created);
  }),
);

router.put(
  "/:id",
  asyncHandler(async (request, response) => {
    requireFields(request.body, ["name"]);
    const updated = await queryOne(
      `update ngos set name = $1, description = $2, focus_area = $3, contact_person = $4, contact_email = $5, contact_phone = $6, address = $7, is_active = $8 where id = $9 returning *`,
      [...ngoValues(request.body), request.params.id],
    );
    if (!updated) throw new HttpError(404, "NGO not found");
    response.json(updated);
  }),
);

/** An NGO that still has activities cannot be deleted (the database also enforces this with a foreign key). */
router.delete(
  "/:id",
  asyncHandler(async (request, response) => {
    const { total } = await queryOne(
      "select count(*)::int as total from activities where ngo_id = $1",
      [request.params.id],
    );
    if (total)
      throw new HttpError(
        409,
        `This NGO still has ${total} activity(ies) and cannot be deleted`,
      );
    await query("delete from ngos where id = $1", [request.params.id]);
    response.status(204).end();
  }),
);

module.exports = router;
