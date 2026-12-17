# Ghost Blue & Aqua Theme - Quick Reference Guide

## Color Palette Quick Reference

### Primary Colors (Use Most Frequently)
```css
/* Ghost Blue - Soft, ethereal blue */
--ghost-blue: #a0d8ff          /* Main ghost blue */
--ghost-blue-bright: #c0e8ff   /* Lighter variant */
--ghost-blue-dark: #5aa8d4     /* Darker variant */

/* Ghost Aqua - Soft, ethereal cyan */
--ghost-aqua: #5fd9d0          /* Main ghost aqua */
--ghost-aqua-bright: #7fe8e0   /* Lighter variant */
--ghost-aqua-dark: #3ba89f     /* Darker variant */
```

### Gradients (Apply to Most Interactive Elements)
```css
--gradient-ghost: linear-gradient(135deg, #a0d8ff 0%, #5fd9d0 100%);
--gradient-accent: linear-gradient(135deg, #c0e8ff 0%, #20e8e0 100%);
```

### Glow Effects
```css
--shadow-glow-blue: 0 0 24px rgba(160, 216, 255, 0.5);
--shadow-glow-teal: 0 0 24px rgba(95, 217, 208, 0.5);
--shadow-glow-mid: 0 0 28px rgba(0, 191, 224, 0.5);
```

### Backgrounds
```css
--bg-primary: #0a0d11;      /* Dark base */
--bg-secondary: #131619;    /* Blue-tinted dark */
--bg-tertiary: #1a1d24;     /* Blue-tinted mid-dark */
```

---

## Component Styling Templates

### Interactive Button
```css
.btn-custom {
  background: var(--gradient-ghost);
  border: 2px solid var(--ghost-blue);
  color: #0a0d11;
  box-shadow: 0 0 16px rgba(160, 216, 255, 0.4);
  transition: all 0.15s ease;
}

.btn-custom:hover {
  background: var(--gradient-accent);
  border-color: var(--ghost-aqua-bright);
  box-shadow: var(--shadow-glow-mid), 0 0 20px rgba(0, 191, 224, 0.6);
  transform: translateY(-2px);
}
```

### Hover State (Simple)
```css
.element:hover {
  background: rgba(160, 216, 255, 0.12);
  color: var(--ghost-aqua);
  box-shadow: inset 0 0 12px rgba(160, 216, 255, 0.2);
}
```

### Focus State
```css
.element:focus-visible {
  outline: 2px solid var(--ghost-aqua);
  outline-offset: 3px;
  box-shadow: 0 0 16px rgba(0, 191, 224, 0.4);
}
```

### Modal Card
```css
.modal {
  background: linear-gradient(180deg, rgba(19, 22, 25, 0.98) 0%, rgba(10, 13, 17, 0.99) 100%);
  border: 2px solid rgba(160, 216, 255, 0.25);
  box-shadow: 0 20px 50px rgba(0, 0, 0, 0.6), var(--shadow-glow-mid);
}

.modal::before {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 3px;
  background: var(--gradient-ghost);
}
```

### Input Field
```css
.input {
  border: 2px solid rgba(160, 216, 255, 0.2);
  background: rgba(26, 50, 100, 0.1);
}

.input:focus {
  border-color: var(--ghost-aqua);
  box-shadow: 0 0 0 3px rgba(160, 216, 255, 0.15), var(--shadow-glow-mid);
  background: rgba(0, 191, 224, 0.08);
}
```

### Toggle Switch (Off → On)
```css
.switch {
  background: rgba(80, 90, 110, 0.6);
  border-radius: 24px;
}

.switch.active {
  background: var(--gradient-ghost);
  box-shadow: 0 0 10px rgba(160, 216, 255, 0.3);
}
```

---

## Styling Guidelines

### Borders
- **Standard Interactive**: `2px solid var(--ghost-blue)` or `rgba(160, 216, 255, 0.2)`
- **Focus/Hover**: `2px solid var(--ghost-aqua)` or `var(--ghost-aqua-bright)`
- **Subtle Divider**: `1px solid rgba(160, 216, 255, 0.1)`
- **Strong Divider**: `1px solid rgba(160, 216, 255, 0.25)`

### Shadows & Glows
- **Subtle Hover**: `inset 0 0 12px rgba(160, 216, 255, 0.2)`
- **Standard Glow**: `var(--shadow-glow-mid)` with `0 0 16px rgba(0, 191, 224, 0.4)`
- **Enhanced Glow**: `var(--shadow-glow-mid), 0 0 20px rgba(0, 191, 224, 0.6)`
- **Inset Depth**: `inset 0 1px 2px rgba(160, 216, 255, 0.05-0.1)`

### Colors & Transparency
- **Very Subtle**: `rgba(160, 216, 255, 0.08-0.12)` for backgrounds
- **Standard**: `rgba(160, 216, 255, 0.15-0.25)` for borders
- **Prominent**: `rgba(160, 216, 255, 0.3-0.5)` for glows
- **Solid**: `var(--ghost-blue)` or `var(--ghost-aqua)` for direct text

### Text Colors
- **Main**: `#f0f4f8` (keep as is)
- **Secondary**: `#b8c5d6` (blue-tinted)
- **Muted**: `#7a8699` (blue-tinted gray)
- **Hover Text**: Change to `var(--ghost-aqua)` for interactivity

### Hover Transformation Formula
```
Scale: 1.05 to 1.15 (depending on element importance)
Translate: -2px (upward on important buttons)
Color: ghost-aqua for icon/text
Shadow: Add 0.4-0.6 more glow
```

---

## Common Patterns

### Primary Call-to-Action Button
```css
.btn-primary {
  background: var(--gradient-ghost);
  border: 2px solid var(--ghost-blue);
  color: #0a0d11;
  font-weight: 600;
  box-shadow: 0 0 16px rgba(160, 216, 255, 0.4), inset 0 1px 2px rgba(255, 255, 255, 0.2);
}

.btn-primary:hover {
  background: var(--gradient-accent);
  border-color: var(--ghost-aqua-bright);
  box-shadow: var(--shadow-glow-mid), 0 0 20px rgba(0, 191, 224, 0.6);
  transform: scale(1.1);
}
```

### Secondary Interactive Element
```css
.btn-secondary {
  background: transparent;
  border: 1px solid rgba(160, 216, 255, 0.2);
  color: var(--ghost-aqua);
}

.btn-secondary:hover {
  background: rgba(160, 216, 255, 0.08);
  border-color: var(--ghost-aqua);
  box-shadow: inset 0 0 12px rgba(160, 216, 255, 0.2);
}
```

### Status Indicator (Active)
```css
.status-active::after {
  background: var(--gradient-ghost);
  box-shadow: 0 0 8px rgba(160, 216, 255, 0.5);
}
```

### Gradient Text
```css
.text-gradient {
  background: var(--gradient-ghost);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
}
```

---

## Migration Checklist

When updating existing components to use Ghost Blue & Aqua theme:

- [ ] Replace all `--brand-*` colors with `--ghost-*` equivalents
- [ ] Change `#ff5500` (orange) to `#a0d8ff` (ghost blue)
- [ ] Update hover backgrounds to use `rgba(160, 216, 255, ...)`
- [ ] Add glow effects using `var(--shadow-glow-mid)` or specific glow variables
- [ ] Change active state colors to aqua variants
- [ ] Update borders to `2px` for visibility and consistency
- [ ] Add inset shadows for depth: `inset 0 1px 2px rgba(...)`
- [ ] Test on dark background for contrast
- [ ] Verify focus states are visible
- [ ] Check hover transitions are smooth (use `0.15s ease` or `0.25s ease`)

---

## Browser Integration Notes

### Chrome Specifications
- **Tab Height**: 35px
- **Nav Bar Height**: 34px
- **Tab Width Range**: 160px - 232px
- **Border Radius**: 10px (tabs), 8px (omnibox)
- **Top Padding**: 6px (tab strip)

### Avoid Breaking These
- Tab strip measurements
- Navigation bar proportions
- Omnibox search field dimensions
- Focus outline offsets (3px minimum)

---

## Accessibility Quick Checks

### Contrast
- Ghost Blue (#a0d8ff) on dark background: **PASS** (High contrast)
- Ghost Aqua (#5fd9d0) on dark background: **PASS** (High contrast)
- Hover states should maintain >= 4.5:1 ratio

### Focus Visibility
- All interactive elements must have visible focus state
- Use 2px outline with 2-3px offset minimum
- Color: Use `var(--ghost-aqua)` for best visibility

### Motion
- All transitions: 0.15s - 0.4s (reduce with `prefers-reduced-motion`)
- Animations: Smooth and non-jarring
- Avoid rapid color flashing

---

## Performance Tips

### CSS Optimization
- ✅ Use CSS custom properties (variables) instead of hardcoding colors
- ✅ Use `transform` for animations (GPU accelerated)
- ✅ Layer shadows efficiently (avoid too many shadows on one element)
- ✅ Use `will-change: transform` for frequently animated elements

### Avoid
- ❌ Calculating colors in JavaScript
- ❌ Using inline styles for theme colors
- ❌ Excessive box-shadow layering (3-4 max per element)
- ❌ Animated gradients (use static gradients only)

---

## Testing Checklist

### Visual Testing
- [ ] All buttons show ghost blue-to-aqua theme
- [ ] Hover states are clearly visible
- [ ] Focus states have outlines
- [ ] Active states use aqua highlights
- [ ] Modals have prominent ghost blue borders
- [ ] Toggles show gradient when active
- [ ] Glows are visible but not overwhelming

### Browser Testing
- [ ] Chrome (reference browser)
- [ ] Firefox
- [ ] Safari (test webkit prefix functions)
- [ ] Edge

### Responsive Testing
- [ ] Desktop (1920x1080+)
- [ ] Tablet (768x1024)
- [ ] Mobile (375x812) - if applicable

### Accessibility Testing
- [ ] Tab navigation works
- [ ] Focus states visible
- [ ] Color contrast passes WCAG AA
- [ ] Screen reader compatible

---

## Still Using Old Colors?

### Quick Find & Replace
```
#ff5500 → var(--ghost-blue) or #a0d8ff
#1A56DB → var(--ghost-blue-dark) or #5aa8d4
#00E5C8 → var(--ghost-aqua) or #5fd9d0
#ff6f26 → var(--ghost-blue-bright) or #c0e8ff
```

### Legacy Variables (Still Work)
```css
--brave-orange: #a0d8ff;              /* Now ghost blue */
--brave-orange-hover: #c0e8ff;        /* Now ghost blue bright */
--brave-orange-glow: rgba(160, 216, 255, 0.3); /* Now ghost blue glow */
```

---

## Support & Questions

### Common Issues

**Q: Text is hard to read with the new colors?**
- Increase contrast by using darker backgrounds or lighter text colors
- Use `--text-main: #f0f4f8` for best readability
- Avoid light text on light ghost blue

**Q: Glow effects are too strong?**
- Reduce opacity: Use `0.2` instead of `0.5` in `rgba(..., 0.2)`
- Use `--shadow-glow` instead of `--shadow-glow-mid` for subtle glow
- Remove glow entirely if not needed

**Q: Old color not updating?**
- Clear browser cache: Ctrl+Shift+Delete
- Verify CSS file is loaded: Check DevTools Network tab
- Ensure no inline styles override CSS classes

---

## Resources

- Main Stylesheet: `src/renderer/styles.css`
- Theme Variables: Lines 1-80 in `styles.css`
- Component Examples: This document
- Full Documentation: `THEME_ENHANCEMENT_DETAILS.md`
