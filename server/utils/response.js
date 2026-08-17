function success(data = null, message = '操作成功') {
  return { success: true, message, data };
}

function fail(message = '操作失败', code = 400) {
  return { success: false, message, code };
}

module.exports = { success, fail };
