export async function loadUserState(client, userId) {
  const result = await client.query("SELECT state FROM user_state WHERE user_id = $1 FOR UPDATE", [userId]);
  return result.rows[0]?.state || {};
}

export async function storeUserState(client, userId, state) {
  await client.query(`
    INSERT INTO user_state (user_id, state) VALUES ($1, $2::jsonb)
    ON CONFLICT (user_id) DO UPDATE SET state = EXCLUDED.state, updated_at = now()
  `, [userId, JSON.stringify(state)]);
}
