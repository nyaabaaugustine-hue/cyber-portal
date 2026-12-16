export type ProductMedia = {
  src: string
  poster?: string
  title: string
  caption: string
}

export const productMedia: ProductMedia[] = [
  { src: '/product/screen-01.png', title: 'Choose how you work', caption: 'Pick chat or terminal mode when you start.' },
  { src: '/product/screen-02.png', title: 'Pick your default agent', caption: 'Select the agent that opens by default.' },
  { src: '/product/screen-03.png', title: 'Set Windows terminal defaults', caption: 'Choose your default shell for new panes.' },
  { src: '/product/screen-04.png', title: 'Set up notifications', caption: 'Get alerted when agents finish or need help.' },
  { src: '/product/screen-05.png', title: 'Create a new bot', caption: 'Build a custom agent for your workflow.' },
  { src: '/product/screen-06.png', title: 'Bot templates', caption: 'Start from ready-made agent templates.' },
  { src: '/product/screen-07.png', title: 'Available agents', caption: 'Install and manage AI agents in one place.' }
]