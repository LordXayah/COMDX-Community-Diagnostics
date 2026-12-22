// Errors with a statusCode below 500 are shown to the client by the server's error handler.
export function httpError(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}

// Lasts until the transaction ends; the archive triggers read it.
export function setActor(client, userId) {
  return client.query("SELECT set_config('comdx.actor', $1, true)", [String(userId)]);
}

export async function withTransaction(pool, work) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
