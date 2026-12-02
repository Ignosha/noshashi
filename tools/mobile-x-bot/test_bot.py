import unittest
from unittest.mock import Mock, patch
import bot

class Publishing(unittest.TestCase):
    def setUp(self):
        self.db = bot.open_db(":memory:")
        self.addCleanup(self.db.close)
        self.update = {"update_id": 42, "message":{"chat":{"type":"private","id":1},"from":{"id":1},"text":"/example"}}
        self.x = Mock()
    @patch("bot.send")
    def test_approval_and_repeat(self, send):
        bot.handle(self.db,self.update,1,self.x)
        self.x.assert_not_called()
        self.x.side_effect = [{"data":{"username":"theNoshashi"}}]+[{"data":{"id":str(i)}} for i in range(3)]
        self.assertIn("/status/0",bot.publish(self.db,42,self.x))
        self.assertEqual(self.x.call_args_list[2].args[2]["reply"],{"in_reply_to_tweet_id":"0"})
        bot.publish(self.db,42,self.x)
        self.assertEqual(self.x.call_count,4)
    @patch("bot.send")
    def test_wrong_owner_and_account(self, send):
        bot.handle(self.db,self.update,2,self.x)
        send.assert_not_called()
        bot.handle(self.db,self.update,1,self.x)
        self.x.return_value={"data":{"username":"other"}}
        self.assertIn("does not match",bot.publish(self.db,42,self.x))
        self.assertEqual(self.x.call_count,1)
    @patch("bot.send")
    def test_uncertain_write(self, send):
        bot.handle(self.db,self.update,1,self.x)
        self.x.side_effect=[{"data":{"username":"theNoshashi"}},{"data":{"id":"100"}},TimeoutError()]
        self.assertIn("Stopped",bot.publish(self.db,42,self.x))
        bot.publish(self.db,42,self.x)
        self.assertEqual(self.x.call_count,3)
