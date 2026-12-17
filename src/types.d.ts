import type { DetailedHTMLProps, HTMLAttributes } from 'react';

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'app-cover': DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & { src?: string };
      'ai-menu': DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & { brand?: string; chat?: string; research?: string };
    }
  }
}
