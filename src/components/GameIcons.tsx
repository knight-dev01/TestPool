import {
  Award,
  Bug,
  Compass,
  Crosshair,
  Crown,
  Flame,
  Gem,
  Shield,
  Sprout,
  Star,
  Swords,
  Zap,
} from 'lucide-react';
import type {BadgeId, LeagueName} from '../types/testpool.ts';

export function LevelIcon({
  name,
  className = 'w-4 h-4',
}: {
  name: string;
  className?: string;
}) {
  switch (name) {
    case 'Champion':
      return <Crown className={`${className} text-amber-600`} />;
    case 'Guardian':
      return <Shield className={`${className} text-slate-800`} />;
    case 'Hunter':
      return <Crosshair className={`${className} text-rose-600`} />;
    case 'Scout':
      return <Compass className={`${className} text-amber-700`} />;
    case 'Newbie':
    default:
      return <Sprout className={`${className} text-slate-600`} />;
  }
}

export function LeagueIcon({
  league,
  className = 'w-4 h-4',
}: {
  league: LeagueName;
  className?: string;
}) {
  switch (league) {
    case 'Diamond':
      return <Gem className={`${className} text-sky-600`} />;
    case 'Gold':
      return <Award className={`${className} text-amber-600`} />;
    case 'Silver':
      return <Award className={`${className} text-slate-500`} />;
    case 'Bronze':
    default:
      return <Award className={`${className} text-amber-700`} />;
  }
}

export function BadgeIcon({
  id,
  className = 'w-5 h-5',
}: {
  id: BadgeId;
  className?: string;
}) {
  switch (id) {
    case 'first-bug':
      return <Bug className={className} />;
    case 'critical-hunter':
      return <Flame className={className} />;
    case '7-day-warrior':
      return <Swords className={className} />;
    case 'duplicate-slayer':
      return <Zap className={className} />;
    case 'improvement-star':
      return <Star className={className} />;
  }
}
