import fs from 'fs/promises';
import path from 'path';
import { load as loadYaml } from 'js-yaml';

const ELECTION_CONFIG_PATH = path.join(process.cwd(), 'election.config.yaml');

export async function getElectionConfig() {
  const raw = await fs.readFile(ELECTION_CONFIG_PATH, 'utf8');
  const parsed = loadYaml(raw);

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid election.config.yaml: expected a YAML object at the root.');
  }

  if (!Array.isArray(parsed.positions)) {
    throw new Error('Invalid election.config.yaml: "positions" must be an array.');
  }

  return parsed;
}
