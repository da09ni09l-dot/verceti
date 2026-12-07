const INSTALLER_URL =
  "https://github.com/da09ni09l-dot/verceti/releases/download/v1.0.2-radagov/RADA-GOV-Setup-1.0.2-x64.exe";

export const runtime = "nodejs";
export const maxDuration = 300;

async function serveInstaller(request: Request) {
  const range = request.headers.get("range");
  const upstream = await fetch(INSTALLER_URL, {
    redirect: "follow",
    headers: range ? { range } : undefined,
    cache: "no-store",
  });

  if (!upstream.ok && upstream.status !== 206) {
    return new Response("Інсталятор тимчасово недоступний", { status: 502 });
  }

  const headers = new Headers({
    "Content-Type": "application/octet-stream",
    "Content-Disposition": 'attachment; filename="RADA-GOV-Setup-1.0.2-x64.exe"',
    "Cache-Control": "public, max-age=300",
    "X-Content-Type-Options": "nosniff",
  });

  for (const name of ["content-length", "content-range", "accept-ranges"]) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }

  return new Response(request.method === "HEAD" ? null : upstream.body, {
    status: upstream.status,
    headers,
  });
}

export async function GET(request: Request) {
  return serveInstaller(request);
}

export async function HEAD(request: Request) {
  return serveInstaller(request);
}
