---
name: The Local
colors:
  surface: '#fdf8f8'
  surface-dim: '#ddd9d8'
  surface-bright: '#fdf8f8'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#f7f3f2'
  surface-container: '#f1edec'
  surface-container-high: '#ebe7e6'
  surface-container-highest: '#e5e2e1'
  on-surface: '#1c1b1b'
  on-surface-variant: '#444748'
  inverse-surface: '#313030'
  inverse-on-surface: '#f4f0ef'
  outline: '#747878'
  outline-variant: '#c4c7c7'
  surface-tint: '#5f5e5e'
  primary: '#000000'
  on-primary: '#ffffff'
  primary-container: '#1c1b1b'
  on-primary-container: '#858383'
  inverse-primary: '#c8c6c5'
  secondary: '#0050cc'
  on-secondary: '#ffffff'
  secondary-container: '#0266ff'
  on-secondary-container: '#f9f7ff'
  tertiary: '#000000'
  on-tertiary: '#ffffff'
  tertiary-container: '#1a1c1d'
  on-tertiary-container: '#838486'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#e5e2e1'
  primary-fixed-dim: '#c8c6c5'
  on-primary-fixed: '#1c1b1b'
  on-primary-fixed-variant: '#474746'
  secondary-fixed: '#dae1ff'
  secondary-fixed-dim: '#b3c5ff'
  on-secondary-fixed: '#001849'
  on-secondary-fixed-variant: '#003fa4'
  tertiary-fixed: '#e2e2e4'
  tertiary-fixed-dim: '#c6c6c8'
  on-tertiary-fixed: '#1a1c1d'
  on-tertiary-fixed-variant: '#454749'
  background: '#fdf8f8'
  on-background: '#1c1b1b'
  surface-variant: '#e5e2e1'
typography:
  display-lg:
    fontFamily: Inter
    fontSize: 48px
    fontWeight: '700'
    lineHeight: 52px
    letterSpacing: -0.04em
  headline-lg:
    fontFamily: Inter
    fontSize: 32px
    fontWeight: '700'
    lineHeight: 38px
    letterSpacing: -0.03em
  headline-lg-mobile:
    fontFamily: Inter
    fontSize: 28px
    fontWeight: '700'
    lineHeight: 32px
    letterSpacing: -0.03em
  headline-md:
    fontFamily: Inter
    fontSize: 24px
    fontWeight: '600'
    lineHeight: 28px
    letterSpacing: -0.02em
  body-lg:
    fontFamily: Inter
    fontSize: 18px
    fontWeight: '400'
    lineHeight: 28px
    letterSpacing: -0.01em
  body-md:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 24px
    letterSpacing: 0em
  label-md:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '600'
    lineHeight: 20px
    letterSpacing: 0.01em
  label-sm:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: '500'
    lineHeight: 16px
    letterSpacing: 0.02em
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  base: 4px
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 32px
  gutter: 16px
  margin-mobile: 20px
  margin-tablet: 40px
---

## Brand & Style

The design system is built on the philosophy of "Hyper-Local Authority." It targets discerning travelers and urban explorers who value speed and curation over infinite scrolling. The personality is expert, decisive, and sophisticated, mirroring the feel of a high-end travel magazine translated into a high-performance digital tool.

The visual style follows a **Modern Minimalist** aesthetic with **Editorial** influences. It prioritizes clarity and intentionality, using generous white space to let high-quality photography take center stage. The interface should feel "invisible" yet premium—disappearing to showcase the destination while providing a fast, tactile, and trustworthy experience.

## Colors

The palette is anchored by **Deep Charcoal**, used for primary text and high-contrast surfaces to establish authority. **Vibrant Electric Blue** serves as the functional accent, reserved strictly for interactive elements, call-to-actions, and navigation highlights. 

The background logic uses a tiered approach:
- **Base:** Crisp White (#FFFFFF) for the cleanest possible reading experience.
- **Surface:** Soft Gray (#F5F5F7) for grouping related content and subtle section differentiation.
- **Status:** Emerald Green is used sparingly for "Open Now" indicators and verified safety badges.

## Typography

This design system utilizes **Inter** across all roles to achieve a unified, systematic look that bridges the gap between editorial style and functional utility. 

- **Headlines:** Use tight letter spacing and heavy weights to create a sense of impact and confidence. Large display sizes should only be used for hero sections or discovery headers.
- **Body:** Prioritize readability with generous line heights (1.5x) to ensure long-form local guides are easy to digest on mobile screens.
- **Labels:** Use uppercase or semi-bold weights for metadata like "Distance" or "Price Range" to maintain hierarchy without increasing font size.

## Layout & Spacing

The layout is based on a **Fluid Grid** model with a focus on mobile-first constraints. 

- **Mobile:** A 4-column grid with 20px outside margins and 16px gutters. 
- **Tablet:** An 8-column grid with 40px margins.
- **Spacing Rhythm:** Use a 4px base unit. Component internal padding should lean towards the larger end (16px/20px) to maintain the "premium" feel and avoid visual clutter.
- **Vertical Rhythm:** Large sections (e.g., between a hero image and a description) should use `xl` (32px) spacing to create distinct editorial "chapters" within the scroll.

## Elevation & Depth

Depth in this design system is achieved through **Ambient Shadows** and **Tonal Layering** rather than heavy gradients.

1.  **Level 0 (Base):** White (#FFFFFF) background for the main canvas.
2.  **Level 1 (Subtle Inset):** Soft Gray (#F5F5F7) used for input fields or background containers for secondary list items.
3.  **Level 2 (Raised):** Cards and floating action buttons use a very soft, diffused shadow: `box-shadow: 0px 4px 20px rgba(26, 26, 26, 0.06);`.
4.  **Level 3 (Overlay):** Modals and drawers use a darker backdrop blur (10px) to focus the user's attention while maintaining the sense of place.

## Shapes

The shape language is defined by **High-Radius Curves**. This softens the "Deep Charcoal" and "Electric Blue" palette, making the expert advice feel approachable.

- **Standard Elements:** Buttons, input fields, and small cards use a 16px radius (`rounded-lg`).
- **Containers:** Large image containers and bottom sheets use a 24px radius (`rounded-xl`) on the top corners or all sides.
- **Tags/Chips:** Use a pill-shaped radius for categorization tags to distinguish them from functional buttons.

## Components

### Buttons
- **Primary:** Deep Charcoal background with White text. 16px radius. Full-width on mobile for ease of reach.
- **Secondary:** White background with a 1px border of Deep Charcoal or Soft Gray.
- **Action:** Electric Blue background, reserved for the "Book" or "Navigate" primary actions.

### Cards
- **Discovery Cards:** Edge-to-edge photography with a subtle gradient overlay at the bottom to ensure text readability. 16px corner radius.
- **Info Cards:** Soft Gray background, no border, used for metadata or secondary details.

### Inputs
- **Search Bar:** Large, 16px radius, with a subtle Level 2 shadow. Uses thin (1.5pt) iconography to maintain the editorial feel.
- **Selection:** Checkboxes and radios use Electric Blue for the active state, maintaining a minimal circular or square footprint.

### Icons
- Use **Linear/Stroke** icons with a consistent 1.5pt or 2pt stroke weight. Avoid filled icons unless they are in an active state (e.g., a "saved" heart).

### Navigation
- **Floating Bottom Bar:** A pill-shaped navigation bar that sits slightly above the bottom edge of the screen, using a backdrop blur and Level 3 shadow for a modern "app-within-app" feel.