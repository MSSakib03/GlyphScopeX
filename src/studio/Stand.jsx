import React from 'react';
import { cn } from '../utils/utils';
import { useStands } from './uprightText';

/** Letters as text, upright where they are read so (uprightText.js); anything else as it is. */
const Stand = ({ children, className }) => (useStands(typeof children === 'string' ? children : '')
  ? <span data-stands className={cn('inline-block align-middle whitespace-nowrap [writing-mode:vertical-lr]', className)}>{children}</span> : children);

export default Stand;
