/**
 * WordPress dependencies
 */
import { store, getContext, getElement } from '@wordpress/interactivity';

const { state } = store('myPlugin', {
  state: {
    count: 0,
  },
  actions: {
    toggle: () => {
      const context = getContext();
      context.isOpen = !context.isOpen;
      state.count++;
    },
    *navigate() {
      const { attributes } = getElement();
      const { actions } = yield import('@wordpress/interactivity-router');
      actions.navigate(attributes['data-navigate-target']);
    },
  },
  callbacks: {
    logIsOpen: () => {
      const { isOpen } = getContext();
      // Log the value of `isOpen` each time it changes.
      console.log(`Is open: ${isOpen}`);
    },
  },
});
