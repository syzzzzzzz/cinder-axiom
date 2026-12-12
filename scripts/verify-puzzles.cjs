const {verifyAllPuzzles}=require('../.test-build/puzzle/PuzzleVerifier');
verifyAllPuzzles().then(report=>{
  console.log(JSON.stringify(report,null,2));
  if(!report.passed)process.exitCode=1;
}).catch(e=>{console.error(e);process.exitCode=1;});
