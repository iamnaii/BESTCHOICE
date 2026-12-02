/** These suites advance global report cursors and drain the staff queue. */
export function assertShopTestDatabase() {
  const url = new URL(process.env.DATABASE_URL ?? 'postgresql://unset/unset');
  const localHarness = url.protocol === 'postgresql:' && url.hostname === 'localhost' &&
    url.username === 'vitest' && url.pathname === '/bc_vitest_test' &&
    /^\/tmp\/bc-vitest-db\.[^/]+\/socket$/.test(url.searchParams.get('host') ?? '');
  const ciService = process.env.GITHUB_ACTIONS === 'true' &&
    url.href === 'postgresql://test:test@localhost:5432/staff_line_test?schema=public';
  if (!localHarness && !ciService) throw new Error('Use tools/test-db-vitest.sh or the dedicated staff LINE CI database');
}
