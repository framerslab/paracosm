/**
 * The digest of a scenario file in hand. It lives beside the creator, which
 * already loads the scenario schema: `editScenario.ts` is read by Run's
 * first screen and the frame, which do not.
 *
 * @module paracosm/dashboard/studio/creator/fileDigest
 */
import { scenarioSourceDigest } from '../../../../../engine/schema/scenario-source.js';

/**
 * The digest of the scenario a file's text holds, as the server writes it,
 * on a page with Web Crypto or without (a server opened over plain http by
 * its address). Empty for text that does not parse.
 */
export async function digestOfText(text: string): Promise<string> {
  try {
    return await scenarioSourceDigest(JSON.parse(text));
  } catch {
    return '';
  }
}
