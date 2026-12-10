/**
 * The app's User-Agent for requests to other servers: MET's terms ask for an identifying one, and Open-Meteo and the
 * Web Page's frame check send the same.
 */
export function userAgent(homey: { manifest?: { version?: string } }): string {
  return `Widgetkeeper/${homey.manifest?.version ?? '0'} github.com/thomassidor/widgetkeeper`;
}
