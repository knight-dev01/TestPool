import type {WorkRules, WorkType} from '../types/work.ts';

export interface WorkTemplate {
  id: string;
  name: string;
  blurb: string;
  /** Illustration key for the picker. */
  art: string;
  workTypes: Omit<WorkType, 'id'>[];
  rules: WorkRules;
}

/** Ready-made boards: pick one, tweak the points, invite the team. */
export const WORK_TEMPLATES: WorkTemplate[] = [
  {
    id: 'support',
    name: 'Customer support',
    blurb: 'Tickets, calls and happy customers.',
    art: 'headset',
    workTypes: [
      {label: 'Ticket resolved', points: 10, hint: 'Paste the ticket link', icon: 'ticket'},
      {label: 'Call handled', points: 8, icon: 'phone'},
      {label: 'Escalation solved', points: 25, hint: 'What was the issue?', requiresEvidence: true, icon: 'flame'},
      {label: '5-star rating', points: 15, requiresEvidence: true, icon: 'star'},
      {label: 'Help article written', points: 30, icon: 'book'},
    ],
    rules: {minActiveDays: 0, minApproved: 0},
  },
  {
    id: 'sales',
    name: 'Sales & outreach',
    blurb: 'Calls, meetings, demos and deals.',
    art: 'handshake',
    workTypes: [
      {label: 'Prospect call', points: 5, icon: 'phone'},
      {label: 'Meeting booked', points: 20, icon: 'calendar'},
      {label: 'Demo given', points: 30, icon: 'presentation'},
      {label: 'Deal closed', points: 100, requiresEvidence: true, icon: 'trophy'},
      {label: 'Referral brought in', points: 40, icon: 'users'},
    ],
    rules: {minActiveDays: 0, minApproved: 0},
  },
  {
    id: 'content',
    name: 'Content & social',
    blurb: 'Posts, videos, designs and articles.',
    art: 'megaphone',
    workTypes: [
      {label: 'Post published', points: 10, hint: 'Link the post', requiresEvidence: true, icon: 'send'},
      {label: 'Design made', points: 15, requiresEvidence: true, icon: 'palette'},
      {label: 'Video made', points: 40, requiresEvidence: true, icon: 'video'},
      {label: 'Article written', points: 35, requiresEvidence: true, icon: 'book'},
      {label: 'Idea pitched', points: 5, icon: 'lightbulb'},
    ],
    rules: {minActiveDays: 0, minApproved: 0},
  },
  {
    id: 'interns',
    name: 'Interns & trainees',
    blurb: 'Tasks, learning and showing up.',
    art: 'graduate',
    workTypes: [
      {label: 'Task completed', points: 10, icon: 'check'},
      {label: 'Course or module done', points: 20, requiresEvidence: true, icon: 'graduation'},
      {label: 'Presentation given', points: 30, icon: 'presentation'},
      {label: 'Helped a teammate', points: 5, icon: 'heart'},
      {label: 'Daily report sent', points: 3, icon: 'clipboard'},
    ],
    rules: {minActiveDays: 0, minApproved: 0},
  },
  {
    id: 'operations',
    name: 'Operations',
    blurb: 'Orders, deliveries, checks and fixes.',
    art: 'boxes',
    workTypes: [
      {label: 'Order processed', points: 5, icon: 'package'},
      {label: 'Delivery completed', points: 10, icon: 'truck'},
      {label: 'Quality check done', points: 8, icon: 'check'},
      {label: 'Problem fixed', points: 25, hint: 'What did you fix?', icon: 'wrench'},
      {label: 'Process improved', points: 40, icon: 'lightbulb'},
    ],
    rules: {minActiveDays: 0, minApproved: 0},
  },
  {
    id: 'blank',
    name: 'Start from scratch',
    blurb: 'Make your own work types.',
    art: 'sparkle',
    workTypes: [{label: 'Task completed', points: 10, icon: 'check'}],
    rules: {minActiveDays: 0, minApproved: 0},
  },
];

export function findWorkTemplate(id: string | undefined): WorkTemplate | undefined {
  return WORK_TEMPLATES.find((t) => t.id === id);
}
