import { useCallback, useEffect, useState } from 'react';
import { DEVELOPERS_STORAGE_KEY, Developer, TaskColor } from '../types/gantt';

const DEV_COLORS: TaskColor[] = ['indigo', 'violet', 'emerald', 'blue', 'amber', 'rose', 'cyan'];

export function sanitizeDeveloper(raw: unknown, fallbackIdx = 0): Developer | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const name = typeof obj.name === 'string' ? obj.name.trim() : '';
  if (!name) return null;
  const id =
    typeof obj.id === 'string' && obj.id.trim()
      ? obj.id.trim()
      : `dev-${Date.now()}-${fallbackIdx}`;
  const role = typeof obj.role === 'string' && obj.role.trim() ? obj.role.trim() : undefined;
  const team = typeof obj.team === 'string' && obj.team.trim() ? obj.team.trim() : undefined;
  const email = typeof obj.email === 'string' && obj.email.trim() ? obj.email.trim() : undefined;
  const color =
    typeof obj.color === 'string' && DEV_COLORS.includes(obj.color as TaskColor)
      ? (obj.color as TaskColor)
      : DEV_COLORS[fallbackIdx % DEV_COLORS.length];
  return {
    id,
    name,
    ...(role ? { role } : {}),
    ...(team ? { team } : {}),
    ...(email ? { email } : {}),
    color,
  };
}

export function loadDevelopers(): Developer[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(DEVELOPERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const result: Developer[] = [];
    parsed.forEach((item, idx) => {
      const dev = sanitizeDeveloper(item, idx);
      if (dev && !seen.has(dev.id)) {
        seen.add(dev.id);
        result.push(dev);
      }
    });
    return result;
  } catch {
    return [];
  }
}

export function saveDevelopers(list: Developer[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(DEVELOPERS_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors
  }
}

export function getDeveloperInitials(name: string): string {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function useDevelopers() {
  const [developers, setDevelopers] = useState<Developer[]>(() => loadDevelopers());

  useEffect(() => {
    saveDevelopers(developers);
  }, [developers]);

  const createDeveloper = useCallback(
    (input: { name: string; role?: string; team?: string; email?: string; color?: TaskColor }): Developer | null => {
      const trimmedName = input.name.trim();
      if (!trimmedName) return null;
      const existing = developers.find(
        (d) => d.name.toLowerCase() === trimmedName.toLowerCase()
      );
      if (existing) return existing;
      const nextDev: Developer = {
        id: `dev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: trimmedName,
        ...(input.role?.trim() ? { role: input.role.trim() } : {}),
        ...(input.team?.trim() ? { team: input.team.trim() } : {}),
        ...(input.email?.trim() ? { email: input.email.trim() } : {}),
        color: input.color || DEV_COLORS[developers.length % DEV_COLORS.length],
      };
      setDevelopers((prev) => [...prev, nextDev]);
      return nextDev;
    },
    [developers]
  );

  const updateDeveloper = useCallback((id: string, patch: Partial<Omit<Developer, 'id'>>) => {
    setDevelopers((prev) =>
      prev.map((d) => {
        if (d.id !== id) return d;
        const nextName = patch.name !== undefined ? patch.name.trim() || d.name : d.name;
        return {
          ...d,
          ...patch,
          name: nextName,
          role: patch.role !== undefined ? patch.role.trim() || undefined : d.role,
          team: patch.team !== undefined ? patch.team.trim() || undefined : d.team,
          email: patch.email !== undefined ? patch.email.trim() || undefined : d.email,
        };
      })
    );
  }, []);

  const deleteDeveloper = useCallback((id: string) => {
    setDevelopers((prev) => prev.filter((d) => d.id !== id));
  }, []);

  return {
    developers,
    setDevelopers,
    createDeveloper,
    updateDeveloper,
    deleteDeveloper,
  };
}
