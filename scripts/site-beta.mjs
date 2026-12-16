// Send only a public website alias to Pages. Keep the Azure host in private operations.
export function registrationEndpoint(origin) {
  if (!origin) return;
  const httpsOrigin =
    /^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
  if (!httpsOrigin.test(origin) || origin.endsWith('.azurewebsites.net')) {
    throw new Error('Expected a public HTTPS alias for the Android beta');
  }
  return origin + '/android-beta';
}
