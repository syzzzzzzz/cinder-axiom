import type { GridWorld } from '../core/GridWorld';
export const PUZZLE_TOOLS = ['WATER', 'OIL', 'ACID', 'SPARK', 'ARC', 'MINI_BOMB'] as const;
export type PuzzleTool = (typeof PUZZLE_TOOLS)[number];
export type Quotas = Partial<Record<PuzzleTool, number>>;
export type SensorRule = 'DESTROY_CORE' | 'COLLECT_MAT' | 'EXTINGUISH_AREA' | 'ENTITY_GOAL';
export interface SensorZone {
  id: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rule: SensorRule;
  targetMat?: number;
  threshold: number;
  currentCount?: number;
  coreIds?: readonly string[];
  entityId?: string;
}
export interface CoreSpec {
  id: string;
  x: number;
  y: number;
  radius?: number;
  trigger?: 'STEAM';
}
export interface BallSpec {
  id: string;
  x: number;
  y: number;
}
export interface LightSpec {
  x: number;
  y: number;
  r: number;
  g: number;
  b: number;
  radius?: number;
}
export interface Thermostat {
  x: number;
  y: number;
  w: number;
  h: number;
  temperature: number;
}
export interface EmberSpec {
  x: number;
  y: number;
  id?: string;
}
export interface PuzzleSetup {
  sensors: SensorZone[];
  cores?: CoreSpec[];
  balls?: BallSpec[];
  lights?: LightSpec[];
  thermostats?: Thermostat[];
  embers?: EmberSpec[];
}
export interface SolutionStep {
  tick: number;
  tool: PuzzleTool;
  x1: number;
  y1: number;
  x2?: number;
  y2?: number;
  radius?: number;
}
export interface PuzzleLevel {
  id: number;
  title: string;
  mechanic: string;
  hint: string;
  quota: Quotas;
  build(world: GridWorld): PuzzleSetup;
  solutionSteps: readonly SolutionStep[];
}
export type PuzzleStatus = 'planning' | 'running' | 'won' | 'failed';
