import type { Settings } from './types.js';

export interface Mission {
  id: string;
  name: string;
  turns: number;
  bystanders: number;
  connections: readonly string[];
}

// City budgets and undirected connections from CGE's original printable mission pad.
export const MISSIONS: readonly Mission[] = [
  {
    id: 'prague',
    name: 'Prague',
    turns: 9,
    bystanders: 9,
    connections: ['berlin', 'cairo', 'moscow'],
  },
  {
    id: 'berlin',
    name: 'Berlin',
    turns: 11,
    bystanders: 2,
    connections: ['prague', 'london', 'paris'],
  },
  { id: 'london', name: 'London', turns: 10, bystanders: 2, connections: ['berlin', 'montreal'] },
  {
    id: 'montreal',
    name: 'Montreal',
    turns: 9,
    bystanders: 2,
    connections: ['london', 'los-alamos'],
  },
  {
    id: 'los-alamos',
    name: 'Los Alamos',
    turns: 8,
    bystanders: 2,
    connections: ['montreal', 'washington-dc'],
  },
  {
    id: 'washington-dc',
    name: 'Washington, D. C.',
    turns: 7,
    bystanders: 2,
    connections: ['los-alamos'],
  },
  { id: 'paris', name: 'Paris', turns: 11, bystanders: 0, connections: ['berlin', 'madrid'] },
  { id: 'madrid', name: 'Madrid', turns: 10, bystanders: 0, connections: ['paris', 'monte-carlo'] },
  {
    id: 'monte-carlo',
    name: 'Monte Carlo',
    turns: 9,
    bystanders: 0,
    connections: ['madrid', 'vatican-city'],
  },
  {
    id: 'vatican-city',
    name: 'Vatican City',
    turns: 8,
    bystanders: 0,
    connections: ['monte-carlo'],
  },
  {
    id: 'cairo',
    name: 'Cairo',
    turns: 9,
    bystanders: 5,
    connections: ['prague', 'baghdad', 'casablanca', 'cape-town'],
  },
  {
    id: 'casablanca',
    name: 'Casablanca',
    turns: 9,
    bystanders: 3,
    connections: ['cairo', 'bogota'],
  },
  {
    id: 'bogota',
    name: 'Bogota',
    turns: 8,
    bystanders: 3,
    connections: ['casablanca', 'rio-de-janeiro'],
  },
  {
    id: 'rio-de-janeiro',
    name: 'Rio de Janeiro',
    turns: 7,
    bystanders: 3,
    connections: ['bogota'],
  },
  {
    id: 'cape-town',
    name: 'Cape Town',
    turns: 10,
    bystanders: 1,
    connections: ['cairo', 'sydney'],
  },
  { id: 'sydney', name: 'Sydney', turns: 9, bystanders: 1, connections: ['cape-town', 'tokyo'] },
  { id: 'tokyo', name: 'Tokyo', turns: 8, bystanders: 1, connections: ['sydney'] },
  { id: 'baghdad', name: 'Baghdad', turns: 8, bystanders: 5, connections: ['cairo', 'dubai'] },
  { id: 'dubai', name: 'Dubai', turns: 7, bystanders: 5, connections: ['baghdad', 'mumbai'] },
  { id: 'mumbai', name: 'Mumbai', turns: 6, bystanders: 5, connections: ['dubai'] },
  {
    id: 'moscow',
    name: 'Moscow',
    turns: 8,
    bystanders: 8,
    connections: ['prague', 'yakutsk', 'bangkok'],
  },
  { id: 'yakutsk', name: 'Yakutsk', turns: 8, bystanders: 4, connections: ['moscow', 'shanghai'] },
  {
    id: 'shanghai',
    name: 'Shanghai',
    turns: 7,
    bystanders: 4,
    connections: ['yakutsk', 'hong-kong'],
  },
  { id: 'hong-kong', name: 'Hong Kong', turns: 6, bystanders: 4, connections: ['shanghai'] },
  { id: 'bangkok', name: 'Bangkok', turns: 7, bystanders: 7, connections: ['moscow', 'singapore'] },
  { id: 'singapore', name: 'Singapore', turns: 6, bystanders: 6, connections: ['bangkok'] },
];

export const missionById = (id?: string) => MISSIONS.find((mission) => mission.id === id);

export function missionSettings(mission: Mission): Settings {
  return {
    difficulty: 'mission',
    missionId: mission.id,
    turns: mission.turns,
    bystanders: mission.bystanders,
  };
}

export function unlockedMissions(completed: readonly string[]): Set<string> {
  const unlocked = new Set(['prague']);
  for (const mission of MISSIONS) {
    if (!completed.includes(mission.id)) continue;
    unlocked.add(mission.id);
    for (const connection of mission.connections) unlocked.add(connection);
  }
  return unlocked;
}
