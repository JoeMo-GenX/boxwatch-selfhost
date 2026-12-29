// Account tools, run inside the api container:
//   docker compose exec api node scripts/admin.js list
//   docker compose exec api node scripts/admin.js make-admin you@example.com
//   docker compose exec api node scripts/admin.js reset-password you@example.com
require('dotenv').config();
const crypto = require('crypto');
const bcrypt = require('bcrypt');
const db = require('../src/config/database');

async function main() {
    const [command, email] = process.argv.slice(2);
    if (command === 'list') {
        const [users] = await db.query('SELECT email, is_admin FROM users ORDER BY id');
        users.forEach(u => console.log(`${u.is_admin ? 'admin' : 'user '}  ${u.email}`));
        return;
    }
    if (!email || !['make-admin', 'reset-password'].includes(command)) {
        throw new Error('Usage: admin.js list | make-admin <email> | reset-password <email>');
    }
    const [users] = await db.query('SELECT id FROM users WHERE email = ?', [email]);
    if (!users.length) throw new Error(`No user with email ${email}`);

    if (command === 'make-admin') {
        await db.query('UPDATE users SET is_admin = 1 WHERE id = ?', [users[0].id]);
        console.log(`${email} is now an admin`);
    } else {
        const password = crypto.randomBytes(12).toString('base64url');
        await db.query(
            'UPDATE users SET password_hash = ?, two_factor_enabled = 0, two_factor_secret = NULL, recovery_codes = NULL WHERE id = ?',
            [await bcrypt.hash(password, 10), users[0].id]
        );
        console.log(`New password for ${email}: ${password}`);
        console.log('Two-factor authentication was turned off for this account.');
    }
}

main().then(() => process.exit(0)).catch(err => { console.error(err.message); process.exit(1); });
