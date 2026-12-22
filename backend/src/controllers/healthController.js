
const getHealth = (req, res) => {
  res.status(200).json({
    success: true,
    message: "CloudVault backend is running!",
    service: "CloudVault API",
  });
};

module.exports = { getHealth };
