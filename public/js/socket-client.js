/**
 * socket-client.js — Campus Bite Canteen | Real-Time Socket.io Client
 * Connects to Socket.io server and handles live order status updates.
 */

(function () {
  // Only initialize if socket.io library is loaded
  if (typeof io === 'undefined') return;

  const socket = io({ transports: ['websocket', 'polling'] });

  socket.on('connect', () => {
    console.log('🔌 Socket.io connected:', socket.id);

    // Auto-join user's room if logged in
    const user = typeof getCurrentUser === 'function' ? getCurrentUser() : null;
    if (user) {
      socket.emit('join_user_room', { userId: user.id, role: user.role });
    }
  });

  socket.on('disconnect', () => {
    console.log('🔌 Socket.io disconnected');
  });

  // Listen for order status updates (broadcasted by staff/admin actions)
  socket.on('order_status_updated', (data) => {
    console.log('📡 Order status update received:', data);

    // Trigger page-level handler if defined (track-order.html, my-orders.html etc.)
    if (typeof window.onOrderStatusUpdated === 'function') {
      window.onOrderStatusUpdated(data);
    }

    // Show toast notification
    if (typeof showToast === 'function') {
      const statusMessages = {
        preparing: { title: '✅ Order Accepted!', msg: `Your order ${data.orderToken || ''} has been accepted by canteen staff.`, type: 'info' },
        ready:     { title: '🔔 Order Ready!',    msg: `Order ${data.orderToken || ''} is ready at Counter #2! Show your PIN.`, type: 'success' },
        completed: { title: '✅ Order Completed', msg: `Order ${data.orderToken || ''} has been picked up. Enjoy!`, type: 'primary' },
        cancelled: { title: '❌ Order Cancelled', msg: `Your order ${data.orderToken || ''} was cancelled.`, type: 'danger' }
      };
      const info = statusMessages[data.status];
      if (info) showToast(info.title, info.msg, info.type, data.status === 'ready');
    }

    // Play audio cue when order is ready
    if (data.status === 'ready' && typeof playNotificationSound === 'function') {
      playNotificationSound('ready');
    }
  });

  // Canteen open/close broadcast
  socket.on('canteen_status_changed', (data) => {
    console.log('📡 Canteen status changed:', data);
    if (typeof showToast === 'function') {
      const isOpen = data.status === 'OPEN';
      showToast(
        isOpen ? '🟢 Canteen Opened!' : '🔴 Canteen Closed',
        isOpen ? 'Campus canteen is now accepting orders.' : 'Campus canteen is now closed for orders.',
        isOpen ? 'success' : 'warning',
        true
      );
    }
  });

  // Expose socket globally if needed
  window._canteenSocket = socket;
})();
