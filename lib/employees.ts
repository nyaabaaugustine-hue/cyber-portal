export type Employee = {
  name: string
  role: string
  summary: string
  features: string[]
}

export const employees: Employee[] = [
  {
    name: 'ORION',
    role: 'AI Chief of Staff',
    summary: 'Plans the work, delegates it to the team and reports back to you.',
    features: [
      'Turns business goals into weekly plans and task lists',
      'Assigns tasks to the other nine AI employees',
      'Tracks progress and flags blockers early',
      'Writes daily and weekly status reports',
      'Prepares briefing notes for the owner',
      'Coordinates handoffs between departments',
      'Keeps a record of decisions and approvals'
    ]
  },
  {
    name: 'HERALD',
    role: 'Marketing and Growth',
    summary: 'Builds campaigns and keeps your brand in front of the right people.',
    features: [
      'Creates campaign plans with goals and budgets',
      'Drafts ad copy for search and social channels',
      'Writes email sequences and newsletters',
      'Builds a content calendar',
      'Prepares SEO briefs and landing page copy',
      'Keeps a consistent brand voice across channels',
      'Reports campaign results and what to change next'
    ]
  },
  {
    name: 'ANCHOR',
    role: 'Sales and Client Relations',
    summary: 'Finds leads, follows up and helps close deals.',
    features: [
      'Researches and qualifies leads',
      'Drafts outreach messages and follow-ups',
      'Writes proposals, quotes and contracts',
      'Tracks deals through the pipeline',
      'Records call notes and next steps',
      'Sends payment and renewal reminders',
      'Handles customer replies and escalates issues'
    ]
  },
  {
    name: 'LEDGER',
    role: 'Accounting and Finance',
    summary: 'Keeps your books tidy and your cash flow clear.',
    features: [
      'Creates and sends invoices',
      'Tracks expenses and sorts transactions',
      'Reconciles accounts against bank statements',
      'Prepares cash flow summaries',
      'Compares budget with actual spending',
      'Chases overdue payments',
      'Builds month-end reports for your accountant'
    ]
  },
  {
    name: 'FORGE',
    role: 'Software and IT',
    summary: 'Handles code, bugs and technical tasks for the business.',
    features: [
      'Writes and edits code for websites and apps',
      'Triages bug reports and fixes issues',
      'Reviews code changes before release',
      'Writes and runs tests',
      'Drafts technical and user documentation',
      'Prepares deployment checklists',
      'Sets up IT tools and writes setup guides'
    ]
  },
  {
    name: 'PULSE',
    role: 'Social Media',
    summary: 'Plans, writes and tracks your social media content.',
    features: [
      'Builds a weekly social media calendar',
      'Drafts posts for each platform',
      'Turns one piece of content into many posts',
      'Writes captions, hooks and hashtags',
      'Summarises comments and messages that need a reply',
      'Spots trends that fit your brand',
      'Reports reach and engagement results'
    ]
  },
  {
    name: 'PEOPLE',
    role: 'Human Resources',
    summary: 'Helps you hire, onboard and manage your team.',
    features: [
      'Writes job descriptions and job posts',
      'Prepares screening questions and interview guides',
      'Summarises candidate notes',
      'Builds onboarding checklists',
      'Drafts policies and staff handbooks',
      'Tracks leave requests and training plans',
      'Helps with performance review forms'
    ]
  },
  {
    name: 'NEXUS',
    role: 'Operations and Administration',
    summary: 'Runs the daily admin so work moves without delays.',
    features: [
      'Writes and updates standard procedures',
      'Records meeting notes and action items',
      'Builds schedules and reminders',
      'Drafts letters, memos and reports',
      'Organises documents and files',
      'Monitors recurring tasks and deadlines',
      'Prepares operations performance summaries'
    ]
  },
  {
    name: 'MERIDIAN',
    role: 'Procurement and Logistics',
    summary: 'Finds suppliers and keeps goods and orders on track.',
    features: [
      'Writes requests for quotes',
      'Compares suppliers on price, speed and terms',
      'Drafts purchase orders',
      'Follows up on prices, orders and delivery dates',
      'Tracks shipments and delivery issues',
      'Lists stock needs and reorder points',
      'Prepares supplier and logistics reports'
    ]
  },
  {
    name: 'INSIGHT',
    role: 'Research and Business Intelligence',
    summary: 'Turns data and research into clear answers for decisions.',
    features: [
      'Researches markets, customers and competitors',
      'Writes competitor briefs and comparisons',
      'Analyses business data and trends',
      'Designs surveys and summarises replies',
      'Builds KPI reports and dashboards',
      'Writes weekly insight summaries with sources',
      'Answers research questions for the rest of the team'
    ]
  }
]
