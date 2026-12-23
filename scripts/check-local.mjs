async function check(name, url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
    const body = await response.text();
    console.log(`${name}: ${response.status} ${body.slice(0, 180)}`);
    return response.ok;
  } catch (error) {
    console.error(`${name}: unavailable - ${error instanceof Error ? error.message : "unknown error"}`);
    return false;
  }
}

const backend = await check("Backend", "http://localhost:3000/");
const metro = await check("Metro", "http://localhost:8081/status");
if (!backend || !metro) process.exit(1);
