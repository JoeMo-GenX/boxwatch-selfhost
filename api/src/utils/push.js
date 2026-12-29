const { Expo } = require('expo-server-sdk');

const expo = new Expo(process.env.EXPO_ACCESS_TOKEN ? { accessToken: process.env.EXPO_ACCESS_TOKEN } : {});

// Pure + testable: build Expo push messages from a list of device tokens.
// Skips tokens that are not valid Expo push tokens.
function buildPushMessages(tokens, { title, body, data }) {
  const messages = [];
  for (const token of tokens) {
    if (!Expo.isExpoPushToken(token)) continue;
    messages.push({ to: token, sound: 'default', title, body, data: data || {} });
  }
  return messages;
}

// Best-effort: sends a push to all of the user's enabled devices. Never throws
// (it is called from inside the alert dispatchers and must not break them).
// Deletes tokens that Expo reports as DeviceNotRegistered.
async function sendPushToUser(userId, { title, body, data } = {}) {
  try {
    const db = require('../config/database');
    const [rows] = await db.query(
      'SELECT expo_push_token FROM devices WHERE user_id = ? AND enabled = 1',
      [userId]
    );
    const messages = buildPushMessages(rows.map((r) => r.expo_push_token), { title, body, data });
    if (!messages.length) return;
    const chunks = expo.chunkPushNotifications(messages);
    for (const chunk of chunks) {
      let tickets = [];
      try {
        tickets = await expo.sendPushNotificationsAsync(chunk);
      } catch (err) {
        console.error('[push] chunk send failed:', err.message);
        continue;
      }
      tickets.forEach((ticket, i) => {
        if (ticket && ticket.status === 'error' && ticket.details && ticket.details.error === 'DeviceNotRegistered') {
          db.query('DELETE FROM devices WHERE expo_push_token = ?', [chunk[i].to]).catch(() => {});
        }
      });
    }
  } catch (err) {
    console.error('[push] sendPushToUser failed:', err.message);
  }
}

module.exports = { sendPushToUser, buildPushMessages };
