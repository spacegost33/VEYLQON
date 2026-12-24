import unittest
from score_android import template, summarize
class ScoreTests(unittest.TestCase):
 def test_blank_does_not_count_as_pass(self):
  r=summarize(template("AIR"))
  self.assertEqual(r["tested"],0);self.assertEqual(r["passed"],0);self.assertFalse(r["comparison_ready"])
 def test_critical_and_latency(self):
  t=template("Candidate");t["results"][0].update(passed=False,latency_ms=1000);t["results"][1].update(passed=True,latency_ms=500)
  r=summarize(t);self.assertEqual(r["tested"],2);self.assertEqual(r["passed"],1);self.assertEqual(r["median_recorded_latency_ms"],750);self.assertEqual(r["critical_failures"],["wake01"])
 def test_duplicate_and_invalid(self):
  t=template("AIR");t["results"].append(t["results"][0])
  with self.assertRaises(ValueError):summarize(t)
  t=template("AIR");t["results"][0]["passed"]=1
  with self.assertRaises(ValueError):summarize(t)
if __name__=="__main__":unittest.main()
