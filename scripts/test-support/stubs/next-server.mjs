// Stand-in for next/server: NextResponse.json answers with a standard Response.
export const NextResponse = {
  json(body, init) {
    return new Response(JSON.stringify(body), { status: (init && init.status) || 200, headers: { 'content-type': 'application/json' } })
  },
}
export { Response as NextResponseOriginal }
