// Solana Actions discovery: Blink clients map a shared /c link to its action API.
const H = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,OPTIONS" };

export const GET = () => Response.json({ rules: [{ pathPattern: "/c", apiPath: "/api/actions/c" }] }, { headers: H });
export const OPTIONS = () => new Response(null, { headers: H });
