let ioInstance = null;

function initSocket(io) {
  ioInstance = io;

  io.on('connection', (socket) => {
    // Client authenticates or joins specific rooms
    socket.on('join_user', (userId) => {
      if (userId) {
        const roomName = `user_${userId}`;
        socket.join(roomName);
      }
    });

    socket.on('join_order', (orderId) => {
      if (orderId) {
        socket.join(`order_${orderId}`);
      }
    });

    socket.on('join_staff', () => {
      socket.join('staff_room');
    });

    socket.on('join_admin', () => {
      socket.join('admin_room');
    });

    socket.on('disconnect', () => {
      // client disconnected
    });
  });

  return ioInstance;
}

function getIO() {
  if (!ioInstance) {
    throw new Error('Socket.io has not been initialized yet!');
  }
  return ioInstance;
}

// Event Emitters
function notifyNewOrder(order) {
  if (!ioInstance) return;
  // Send to staff and admin channels
  ioInstance.to('staff_room').emit('new_order', {
    order,
    timestamp: new Date().toISOString(),
    soundAlert: true
  });
  ioInstance.to('admin_room').emit('new_order', {
    order,
    timestamp: new Date().toISOString()
  });
}

function notifyOrderStatus(orderId, userId, status, fullOrderData) {
  if (!ioInstance) return;
  const payload = {
    orderId,
    status,
    order: fullOrderData,
    timestamp: new Date().toISOString(),
    message: getStatusMessage(status, fullOrderData?.order_token)
  };

  // Notify specific user room
  if (userId) {
    ioInstance.to(`user_${userId}`).emit('order_status_update', payload);
  }
  // Notify anyone currently tracking this order page
  ioInstance.to(`order_${orderId}`).emit('order_status_update', payload);

  // Notify staff and admin so their live dashboards update instantly
  ioInstance.to('staff_room').emit('order_queue_update', payload);
  ioInstance.to('admin_room').emit('order_queue_update', payload);
}

function notifyInventoryAlert(foodItem) {
  if (!ioInstance) return;
  ioInstance.to('staff_room').emit('inventory_alert', {
    item: foodItem,
    message: `⚠️ Low Stock Warning: ${foodItem.name} has only ${foodItem.stock_quantity} left!`
  });
  ioInstance.to('admin_room').emit('inventory_alert', {
    item: foodItem,
    message: `⚠️ Low Stock Warning: ${foodItem.name} has only ${foodItem.stock_quantity} left!`
  });
}

function notifyCanteenSettings(settings) {
  if (!ioInstance) return;
  ioInstance.emit('system_settings_updated', settings);
}

function getStatusMessage(status, token) {
  const tokenStr = token ? `(#${token})` : '';
  switch (status) {
    case 'placed':
      return `Your order ${tokenStr} has been successfully placed!`;
    case 'preparing':
      return `✅ Your order ${tokenStr} has been accepted by the canteen staff!`;
    case 'ready':
      return `🎉 Ding! Your order ${tokenStr} is READY for pickup at the counter!`;
    case 'completed':
      return `✅ Enjoy your meal! Order ${tokenStr} has been picked up.`;
    case 'cancelled':
      return `❌ Your order ${tokenStr} was cancelled. Money will be refunded to your original payment source.`;
    default:
      return `Order ${tokenStr} status updated to ${status}.`;
  }
}

module.exports = {
  initSocket,
  getIO,
  notifyNewOrder,
  notifyOrderStatus,
  notifyInventoryAlert,
  notifyCanteenSettings
};

