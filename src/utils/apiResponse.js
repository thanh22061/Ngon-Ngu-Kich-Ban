class ApiResponse {
  static success(res, data = null, message = 'Success', statusCode = 200) {
    return res.status(statusCode).json({
      success: true,
      message,
      data,
    });
  }

  static created(res, data = null, message = 'Created successfully') {
    return res.status(201).json({
      success: true,
      message,
      data,
    });
  }

  static parsePagination(query = {}, defaultLimit = 20) {
    const page = parseInt(query.page || 1);
    const limit = parseInt(query.limit || defaultLimit);
    return {
      page,
      limit,
      skip: (page - 1) * limit,
    };
  }
}

module.exports = ApiResponse;
