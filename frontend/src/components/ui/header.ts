/**
 * The icons of the header's right group use the whole 28px grid they are drawn on, like the drawing toolbar, so the
 * 1px lines stay sharp (any other size blurs them). The click area is 34px inside the 38px header.
 */
export const HEADER_ICON = 28;
export const HEADER_BUTTON = 'grid place-items-center w-[34px] h-[34px] shrink-0 rounded transition-colors cursor-pointer';

/**
 * The box around the tab bar and the toolbar. It must not clip: the layout picker and the snapshot menu hang below
 * the toolbar, and an `overflow-hidden` box hid them from the interface shell (#49) on.
 */
export const HEADER_BOX = 'ui-scaled shrink-0 rounded-md bg-panel';
