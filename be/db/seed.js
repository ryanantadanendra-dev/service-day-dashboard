// Demo data. Dates are relative to today so the demo always has upcoming activities.
// Refuses to run on a database that already has users, unless --reset is given (which wipes the tables first).
const bcrypt = require('bcryptjs');
const config = require('../src/config');
const { pool } = require('../src/db');

const DEMO_PASSWORD = '123456';

(async () => {
  const existing = (await pool.query('select count(*)::int as total from users')).rows[0].total;
  if (existing && !process.argv.includes('--reset')) { console.log('Database already has users. Use "npm run db:seed -- --reset" to wipe and reseed.'); await pool.end(); return; }
  if (process.argv.includes('--reset')) await pool.query('truncate notification_reads, notifications, ngo_messages, reminder_logs, reminder_schedules, broadcasts, registrations, activities, users, ngos, categories, departments restart identity cascade');

  const today = (await pool.query(`select (now() at time zone '${config.timezone}')::date as today`)).rows[0].today;
  const dayOffset = days => { const date = new Date(today); date.setUTCDate(date.getUTCDate() + days); return date.toISOString().slice(0, 10); };
  const passwordHash = bcrypt.hashSync(DEMO_PASSWORD, 10);

  for (const name of ['IT', 'Human Resources', 'Marketing', 'Finance', 'Operations']) await pool.query('insert into departments (name) values ($1)', [name]);
  for (const [name, icon] of [['Environment', 'fa-leaf'], ['Education', 'fa-graduation-cap'], ['Health', 'fa-heart-pulse'], ['Community', 'fa-people-group'], ['Animal Welfare', 'fa-paw']]) await pool.query('insert into categories (name, icon) values ($1, $2)', [name, icon]);
  for (const ngo of [
    ['Green Earth Foundation', 'Environmental conservation', 'Environment', 'Dewa Putra', 'info@greenearth.org', '0361000001', 'Denpasar, Bali'],
    ['Bright Future Education', 'Education for children', 'Education', 'Ayu Lestari', 'contact@brightfuture.org', '0361000002', 'Ubud, Bali'],
    ['Healthy Smile Care', 'Community health services', 'Health', 'Made Wirawan', 'hello@healthysmile.org', '0361000003', 'Sanur, Bali'],
    ['Paws & Love Shelter', 'Animal shelter', 'Animal Welfare', 'Komang Sari', 'paws@shelter.org', '0361000004', 'Kuta, Bali'],
  ]) await pool.query('insert into ngos (name, description, focus_area, contact_person, contact_email, contact_phone, address) values ($1,$2,$3,$4,$5,$6,$7)', ngo);

  for (const user of [
    ['Budi Santoso', 'budi@company.com', 'Employee', 1, 'Software Engineer', '081234500001'],
    ['Sari Dewi', 'sari@company.com', 'Employee', 2, 'HR Officer', '081234500002'],
    ['Andi Pratama', 'andi@company.com', 'Employee', 3, 'Marketing Staff', '081234500003'],
    ['Rina Wijaya', 'rina@company.com', 'Admin', 2, 'CSR Manager', '081234500004'],
    ['Made Arta', 'made@company.com', 'Employee', 4, 'Finance Analyst', '081234500005'],
    ['Putri Ayu', 'putri@company.com', 'Employee', 5, 'Operations Staff', '081234500006'],
    ['Dewa Mahendra', 'dewa@company.com', 'Super Admin', 1, 'Head of CSR', '081234500007'],
  ]) await pool.query('insert into users (name, email, password_hash, role, department_id, position, phone) values ($1,$2,$3,$4,$5,$6,$7)', [user[0], user[1], passwordHash, user[2], user[3], user[4], user[5]]);

  // title, ngo, category, location, activity day offset, total slots, cut-off offset, status
  for (const activity of [
    ['Beach Clean-Up Kuta', 1, 1, 'Kuta Beach', 11, 30, 7, 'Open'],
    ['Teaching English for Kids', 2, 2, 'Ubud Community Center', 18, 2, 14, 'Open'],
    ['Free Health Check Camp', 3, 3, 'Sanur Village Hall', 6, 25, 3, 'Open'],
    ['Animal Shelter Care Day', 4, 5, 'Kuta Shelter', 9, 20, 5, 'Cancelled'],
    ['Tree Planting Bedugul', 1, 1, 'Bedugul', -15, 40, -20, 'Completed'],
    ['Community Food Drive', 2, 4, 'Denpasar Town Hall', 26, 50, 20, 'Open'],
    ['Mangrove Replanting', 1, 1, 'Benoa Mangrove Park', 4, 20, 2, 'Open'],
  ]) await pool.query(
    `insert into activities (title, description, ngo_id, category_id, location, activity_date, start_time, end_time, duration_hours, total_slots, registration_deadline, registration_deadline_time, status, created_by)
     values ($1, $2, $3, $4, $5, $6, '08:00', '12:00', 4, $7, $8, '17:00', $9, 4)`,
    [activity[0], `${activity[0]} - volunteer activity with our NGO partner. Bring water and wear comfortable clothes.`, activity[1], activity[2], activity[3], dayOffset(activity[4]), activity[5], dayOffset(activity[6]), activity[7]]);

  // user, activity, status, notes. Only the completed activity (5) has an attended + checked-in registration.
  for (const registration of [
    [1, 1, 'Approved', 'Shirt size L'], [2, 1, 'Pending', ''], [1, 2, 'Approved', ''], [3, 3, 'Approved', 'Vegetarian'], [2, 5, 'Cancelled', 'Unavailable'],
    [5, 1, 'Approved', 'Shirt size M'], [6, 3, 'Approved', ''], [6, 6, 'Pending', 'Bringing own vehicle'], [3, 7, 'Approved', ''], [5, 7, 'Rejected', 'Schedule conflict'],
    [1, 5, 'Attended', ''], [2, 6, 'Approved', 'Peanut allergy'],
  ]) await pool.query(
    `insert into registrations (user_id, activity_id, status, notes, checked_in_at) values ($1, $2, $3, $4, case when $3 = 'Attended' then now() - interval '15 days' else null end)`, registration);

  await pool.query(`insert into reminder_schedules (activity_id, interval_days, last_slots_threshold, is_enabled) values (null, '{7,3,1}', 3, true)`);
  console.log(`Seed finished. All demo accounts use the password "${DEMO_PASSWORD}": budi@company.com (Employee), rina@company.com (Admin), dewa@company.com (Super Admin).`);
  await pool.end();
})().catch(error => { console.error('Seed failed:', error.message); process.exit(1); });
