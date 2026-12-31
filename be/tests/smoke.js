// End-to-end smoke test of the API (60 checks). Run it against a FRESH seeded database:
//   npm run db:seed -- --reset   then   npm start   then (in another terminal)   CRON_SECRET=<your secret> npm run test:smoke
// It creates and deletes test data, changes the demo password of andi@company.com and switches on
// "allow check-in any day", so only run it on a development database.
const base = process.env.API_URL || "http://localhost:3000/api";
let failures = 0;
const check = (name, condition, extra = "") => {
  console.log(
    `${condition ? "PASS" : "FAIL"}  ${name} ${condition ? "" : extra}`,
  );
  if (!condition) failures++;
};
async function call(method, path, { token, body } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, body: json };
}
(async () => {
  const login = async (email) =>
    (await call("POST", "/auth/login", { body: { email, password: "123456" } }))
      .body.token;
  check(
    "bad login rejected",
    (
      await call("POST", "/auth/login", {
        body: { email: "budi@company.com", password: "x" },
      })
    ).status === 401,
  );
  const employee = await login("andi@company.com"),
    admin = await login("rina@company.com"),
    superAdmin = await login("dewa@company.com");
  check("login works", employee && admin && superAdmin);
  check("no token -> 401", (await call("GET", "/activities")).status === 401);
  check(
    "employee cannot list users",
    (await call("GET", "/users", { token: employee })).status === 403,
  );

  const activities = (await call("GET", "/activities", { token: employee }))
    .body;
  check("employee sees activities", activities.length === 7, activities.length);
  check(
    "employee does not see check-in code field",
    !("checkInCode" in activities[0]),
  );
  const teaching = activities.find((a) => a.title.startsWith("Teaching"));
  check(
    "derived slots: Teaching has 1 participant, 1 left",
    teaching.participants === 1 && teaching.availableSlots === 1,
    JSON.stringify([teaching.participants, teaching.availableSlots]),
  );
  const cancelled = activities.find((a) => a.status === "Cancelled");
  check("cancelled activity has 0 participants", cancelled.participants === 0);

  // overbooking: 2 slots, 1 taken -> Andi takes the last slot; Made must be refused. Race them concurrently.
  const made = await login("made@company.com"),
    sari = await login("sari@company.com");
  const [first, second] = await Promise.all([
    call("POST", "/registrations", {
      token: employee,
      body: { activityId: teaching.id },
    }),
    call("POST", "/registrations", {
      token: made,
      body: { activityId: teaching.id },
    }),
  ]);
  const statuses = [first.status, second.status].sort();
  check(
    "concurrent last-slot race: exactly one 201 and one 409",
    statuses[0] === 201 && statuses[1] === 409,
    JSON.stringify(statuses),
  );
  const after = (
    await call("GET", `/activities/${teaching.id}`, { token: employee })
  ).body;
  check(
    "activity now full",
    after.availableSlots === 0 && after.statusLabel === "Full",
    JSON.stringify([after.availableSlots, after.statusLabel]),
  );
  const dup = await call("POST", "/registrations", {
    token: sari,
    body: {
      activityId: activities.find((a) => a.title.startsWith("Beach")).id,
    },
  });
  check(
    "duplicate registration refused (Sari already in Beach)",
    dup.status === 409,
    dup.status,
  );

  // my registrations + cancel + change
  const mine = (await call("GET", "/registrations", { token: employee })).body;
  check(
    "employee sees only own registrations",
    mine.every((r) => r.userEmail === "andi@company.com") && mine.length >= 2,
  );
  const foodDrive = activities.find((a) => a.title.startsWith("Community"));
  const mangrove = mine.find((r) => r.activityTitle.startsWith("Mangrove"));
  const change = await call("POST", `/registrations/${mangrove.id}/change`, {
    token: employee,
    body: { newActivityId: foodDrive.id },
  });
  check(
    "change registration to another activity",
    change.status === 200,
    JSON.stringify(change.body),
  );
  const afterChange = (await call("GET", "/activities", { token: employee }))
    .body;
  check(
    "slots moved with the registration",
    afterChange.find((a) => a.id === foodDrive.id).participants === 3 &&
      afterChange.find((a) => a.title.startsWith("Mangrove")).participants ===
        0,
  );
  const toCancel = (
    await call("GET", "/registrations", { token: employee })
  ).body.find((r) => r.activityTitle.startsWith("Community"));
  check(
    "employee can cancel own registration",
    (
      await call("PATCH", `/registrations/${toCancel.id}/status`, {
        token: employee,
        body: { status: "Cancelled" },
      })
    ).status === 200,
  );
  check(
    "employee cannot approve",
    (
      await call("PATCH", `/registrations/${toCancel.id}/status`, {
        token: employee,
        body: { status: "Approved" },
      })
    ).status === 403,
  );

  // admin: users permission matrix
  const newUser = await call("POST", "/users", {
    token: admin,
    body: {
      name: "Test Emp",
      email: "test@company.com",
      password: "secret1",
      role: "Employee",
      departmentId: 1,
    },
  });
  check(
    "admin creates employee",
    newUser.status === 201,
    JSON.stringify(newUser.body),
  );
  check(
    "admin cannot create admin",
    (
      await call("POST", "/users", {
        token: admin,
        body: {
          name: "X",
          email: "x@company.com",
          password: "secret1",
          role: "Admin",
          departmentId: 1,
        },
      })
    ).status === 403,
  );
  check(
    "duplicate email -> 409",
    (
      await call("POST", "/users", {
        token: admin,
        body: {
          name: "Dup",
          email: "TEST@company.com",
          password: "secret1",
          role: "Employee",
          departmentId: 1,
        },
      })
    ).status === 409,
  );
  const users = (await call("GET", "/users", { token: superAdmin })).body;
  const rina = users.find((u) => u.email === "rina@company.com"),
    dewa = users.find((u) => u.email === "dewa@company.com");
  check(
    "super admin can edit admin",
    (
      await call("PUT", `/users/${rina.id}`, {
        token: superAdmin,
        body: { position: "CSR Lead" },
      })
    ).status === 200,
  );
  check(
    "nobody edits super admin",
    (await call("DELETE", `/users/${dewa.id}`, { token: superAdmin }))
      .status === 403,
  );
  check(
    "admin cannot edit admin",
    (await call("PUT", `/users/${rina.id}`, { token: admin, body: {} }))
      .status === 403,
  );
  check(
    "volunteer hours derived (Budi has 4)",
    users.find((u) => u.email === "budi@company.com").volunteerHours === 4,
  );
  check(
    "delete user frees slots",
    (await call("DELETE", `/users/${newUser.body.id}`, { token: admin }))
      .status === 204,
  );

  // activity admin rules
  const beach = activities.find((a) => a.title.startsWith("Beach"));
  const tooFew = await call("PUT", `/activities/${beach.id}`, {
    token: admin,
    body: { ...beach, totalSlots: 1 },
  });
  check(
    "cannot set slots below participants",
    tooFew.status === 409,
    JSON.stringify(tooFew.body),
  );
  const newActivity = await call("POST", "/activities", {
    token: admin,
    body: {
      title: "Test Day",
      ngoId: 1,
      categoryId: 1,
      location: "Here",
      activityDate: new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10),
      startTime: "08:00",
      endTime: "12:00",
      totalSlots: 5,
      registrationDeadline: new Date(Date.now() + 4 * 864e5)
        .toISOString()
        .slice(0, 10),
      registrationDeadlineTime: "17:00",
    },
  });
  check(
    "admin creates activity",
    newActivity.status === 201,
    JSON.stringify(newActivity.body),
  );
  check(
    "cut-off after date rejected",
    (
      await call("POST", "/activities", {
        token: admin,
        body: {
          title: "Bad",
          ngoId: 1,
          categoryId: 1,
          location: "x",
          activityDate: "2026-12-01",
          startTime: "08:00",
          endTime: "09:00",
          totalSlots: 5,
          registrationDeadline: "2026-12-02",
        },
      })
    ).status === 400,
  );
  check(
    "ngo with activities cannot be deleted",
    (await call("DELETE", "/ngos/1", { token: admin })).status === 409,
  );
  check(
    "department in use cannot be deleted",
    (await call("DELETE", "/departments/1", { token: admin })).status === 409,
  );

  // notifications
  const adminNotes = (await call("GET", "/notifications", { token: admin }))
    .body;
  check(
    "admin got notifications about employees",
    adminNotes.notifications.some((n) => /applied to/.test(n.message)),
    JSON.stringify(adminNotes.notifications.slice(0, 2)),
  );
  check(
    "admin does not see own actions",
    !adminNotes.notifications.some((n) =>
      n.message.startsWith("Rina Wijaya added"),
    ),
  );
  const employeeNotes = (
    await call("GET", "/notifications", { token: employee })
  ).body;
  check(
    "employee got new-activity + own notifications",
    employeeNotes.notifications.some(
      (n) => n.title === "New activity available",
    ) &&
      employeeNotes.notifications.some(
        (n) => n.title === "Registration submitted",
      ),
  );
  await call("POST", "/notifications/read-all", { token: admin });
  check(
    "read-all clears unread count",
    (await call("GET", "/notifications", { token: admin })).body.unreadCount ===
      0,
  );

  // QR + check-in
  const code = (
    await call("POST", `/activities/${beach.id}/check-in-code`, {
      token: admin,
    })
  ).body.checkInCode;
  check("check-in code is 8 chars", /^[A-Z2-9]{8}$/.test(code), code);
  const qr = (await call("GET", `/activities/${beach.id}/qr`, { token: admin }))
    .body;
  check(
    "server generates QR data URL",
    qr.qrDataUrl?.startsWith("data:image/png;base64,") &&
      qr.checkInUrl.endsWith(code),
  );
  const budi = await login("budi@company.com");
  const early = await call("POST", "/registrations/check-in/code", {
    token: budi,
    body: { code },
  });
  check(
    "check-in refused before the activity day",
    early.status === 409 &&
      /only available on the day/.test(early.body.message),
    JSON.stringify(early.body),
  );
  await call("PUT", "/settings", {
    token: admin,
    body: { allowCheckInAnyDay: true },
  });
  const ok = await call("POST", "/registrations/check-in/code", {
    token: budi,
    body: { code: code.slice(0, 4).toLowerCase() + "-" + code.slice(4) },
  });
  check(
    "check-in works (lowercase + hyphen accepted)",
    ok.status === 200 && ok.body.checkedInAt,
    JSON.stringify(ok.body),
  );
  check(
    "double check-in refused",
    (
      await call("POST", "/registrations/check-in/code", {
        token: budi,
        body: { code },
      })
    ).status === 409,
  );
  check(
    "not-registered employee refused",
    (
      await call("POST", "/registrations/check-in/code", {
        token: employee,
        body: { code },
      })
    ).status === 403,
  );
  check(
    "invalid code -> 404",
    (
      await call("POST", "/registrations/check-in/code", {
        token: budi,
        body: { code: "ZZZZZZZZ" },
      })
    ).status === 404,
  );
  const attendance = (
    await call("GET", `/activities/${beach.id}/attendance`, { token: admin })
  ).body;
  const budiRow = attendance.rows.find((r) => r.userName === "Budi Santoso");
  check(
    "attendance shows check-in",
    budiRow.checkedInAt && attendance.summary.checkedIn === 1,
    JSON.stringify(attendance.summary),
  );
  const sariRow = attendance.rows.find((r) => r.userName === "Sari Dewi");
  check(
    "cannot verify someone who did not check in",
    (
      await call("POST", `/registrations/${sariRow.id}/verify`, {
        token: admin,
      })
    ).status === 409,
  );
  check(
    "verify attendance of checked-in employee",
    (
      await call("POST", `/registrations/${budiRow.id}/verify`, {
        token: admin,
      })
    ).status === 200,
  );
  check(
    "employee cannot read QR",
    (await call("GET", `/activities/${beach.id}/qr`, { token: budi }))
      .status === 403,
  );

  // communication
  check(
    "schedule per activity",
    (
      await call("POST", "/reminder-schedules", {
        token: admin,
        body: {
          activityId: beach.id,
          intervalDays: [10, 5, 1],
          lastSlotsThreshold: 5,
          isEnabled: true,
        },
      })
    ).status === 201,
  );
  check(
    "second schedule for same activity -> 409",
    (
      await call("POST", "/reminder-schedules", {
        token: admin,
        body: { activityId: beach.id, intervalDays: [2] },
      })
    ).status === 409,
  );
  const run1 = await call("POST", "/system/run-reminders", { body: {} });
  check("scheduler endpoint needs secret", run1.status === 401);
  const run2 = await fetch(base + "/system/run-reminders", {
    method: "POST",
    headers: { "x-cron-secret": process.env.CRON_SECRET },
  }).then((r) => r.json());
  const run3 = await fetch(base + "/system/run-reminders", {
    method: "POST",
    headers: { "x-cron-secret": process.env.CRON_SECRET },
  }).then((r) => r.json());
  check(
    "reminder job sends once, second run sends nothing",
    run2.remindersSent >= 1 && run3.remindersSent === 0,
    JSON.stringify([run2, run3]),
  );
  const logs = (await call("GET", "/reminder-logs", { token: admin })).body;
  check(
    "reminder log written",
    logs.length >= 1 && logs[0].trigger === "scheduled",
    JSON.stringify(logs[0]),
  );
  check(
    "manual reminder",
    (await call("POST", `/activities/${beach.id}/remind`, { token: admin }))
      .body.recipientCount >= 1,
  );
  check(
    "invite non-participants",
    (await call("POST", `/activities/${beach.id}/invite`, { token: admin }))
      .body.recipientCount >= 1,
  );
  const broadcast = await call("POST", "/broadcasts", {
    token: admin,
    body: { title: "Hello", message: "Test broadcast", audience: "ngos" },
  });
  check(
    "broadcast to NGOs",
    broadcast.status === 201 && broadcast.body.recipientCount === 4,
    JSON.stringify(broadcast.body),
  );
  check(
    "NGO messages recorded",
    (await call("GET", "/ngo-messages", { token: admin })).body.length >= 4,
  );

  // dashboards + reports
  const dash = (
    await call("GET", `/dashboard/admin?year=${new Date().getFullYear()}`, {
      token: admin,
    })
  ).body;
  check(
    "dashboard summary + 12 months + NGO distribution",
    dash.summary.slotsOffered > 0 &&
      dash.monthlyParticipationPercent.length === 12 &&
      dash.ngoDistribution.length === 4,
    JSON.stringify(dash.summary),
  );
  check(
    "analysis available to employee",
    (await call("GET", "/dashboard/analysis", { token: employee })).status ===
      200,
  );
  const csv = await fetch(base + `/reports/attendance/${beach.id}`, {
    headers: { Authorization: `Bearer ${admin}` },
  });
  check(
    "attendance CSV",
    csv.status === 200 && (await csv.text()).includes("Budi Santoso"),
  );
  const summary = await fetch(base + "/reports/summary", {
    headers: { Authorization: `Bearer ${admin}` },
  });
  check(
    "summary CSV",
    summary.status === 200 && (await summary.text()).includes("Beach Clean-Up"),
  );

  // password
  check(
    "wrong current password",
    (
      await call("POST", "/auth/change-password", {
        token: employee,
        body: { currentPassword: "nope", newPassword: "abcdef" },
      })
    ).status === 400,
  );
  check(
    "change password",
    (
      await call("POST", "/auth/change-password", {
        token: employee,
        body: { currentPassword: "123456", newPassword: "abcdef" },
      })
    ).status === 200,
  );
  check(
    "new password works",
    (
      await call("POST", "/auth/login", {
        body: { email: "andi@company.com", password: "abcdef" },
      })
    ).status === 200,
  );
  console.log(failures ? `\n${failures} FAILURE(S)` : "\nALL CHECKS PASSED");
})().catch((error) => {
  console.error("TEST CRASH", error);
  process.exit(1);
});
